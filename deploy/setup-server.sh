#!/usr/bin/env bash
set -euo pipefail

# One-time server setup for Ubuntu 24.04 LTS and 26.04 LTS (safe to run multiple times).
# Installs: 4 GB swap, Docker Engine + Compose v2, Java 21, Jenkins, psql client.
# Configures: docker group access, /opt/expense-tracker, Jenkins 384m heap & 1 executor.

if [ "${EUID}" -ne 0 ]; then
    echo "Please run this script with sudo: sudo bash setup-server.sh" >&2
    exit 1
fi

export DEBIAN_FRONTEND=noninteractive

# Read Ubuntu codename (e.g., noble for 24.04, resolute for 26.04).
if [ -r /etc/os-release ]; then
    . /etc/os-release
else
    echo "ERROR: Cannot read /etc/os-release." >&2
    exit 1
fi
UBUNTU_CODENAME="${VERSION_CODENAME:-}"
echo "==> Detected OS: ${PRETTY_NAME:-Ubuntu} (codename: ${UBUNTU_CODENAME})"

# 1. Create a 4 GB swap file so builds and Jenkins fit comfortably on a 1 GB t3.micro.
echo "==> Step 1: Configuring 4 GB swap file..."
if [ -f /swapfile ]; then
    echo "    /swapfile already exists; skipping creation."
    if ! swapon --show=NAME --noheadings | grep -qx '/swapfile'; then
        chmod 600 /swapfile
        swapon /swapfile || true
    fi
else
    fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096 status=progress
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
fi

if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Moderate swappiness keeps active app pages in RAM while allowing build spikes to swap.
cat >/etc/sysctl.d/99-swap.conf <<'EOF'
vm.swappiness=20
EOF
sysctl -p /etc/sysctl.d/99-swap.conf >/dev/null || true

# 2. Install base utilities including postgresql-client for testing RDS connectivity.
echo "==> Step 2: Installing base packages..."
apt-get update -y
apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    lsb-release \
    git \
    postgresql-client

install -m 0755 -d /etc/apt/keyrings

# 3. Install Docker Engine and the Compose v2 plugin.
#    Try Docker's official apt repository first; if it lacks packages for this Ubuntu
#    release (for example a brand-new LTS release), fall back to Ubuntu's packages.
echo "==> Step 3: Installing Docker Engine and Docker Compose plugin..."
USE_UBUNTU_DOCKER=0

if [ -n "${UBUNTU_CODENAME}" ]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    ARCH="$(dpkg --print-architecture)"
    cat >/etc/apt/sources.list.d/docker.list <<EOF
deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME} stable
EOF

    if ! apt-get update -y; then
        echo "    Docker official repo failed for '${UBUNTU_CODENAME}'; falling back to Ubuntu packages."
        rm -f /etc/apt/sources.list.d/docker.list
        USE_UBUNTU_DOCKER=1
        apt-get update -y
    else
        CANDIDATE="$(apt-cache policy docker-ce 2>/dev/null | awk '/Candidate:/ {print $2}')"
        if [ -z "${CANDIDATE}" ] || [ "${CANDIDATE}" = "(none)" ]; then
            echo "    docker-ce has no package for '${UBUNTU_CODENAME}'; falling back to Ubuntu packages."
            rm -f /etc/apt/sources.list.d/docker.list
            USE_UBUNTU_DOCKER=1
            apt-get update -y
        fi
    fi
else
    USE_UBUNTU_DOCKER=1
fi

if [ "${USE_UBUNTU_DOCKER}" -eq 0 ]; then
    apt-get install -y \
        docker-ce \
        docker-ce-cli \
        containerd.io \
        docker-buildx-plugin \
        docker-compose-plugin
else
    apt-get install -y docker.io docker-compose-v2
fi

systemctl enable --now docker
echo "    Docker version: $(docker --version)"
echo "    Compose version: $(docker compose version)"

# 4. Install Java 21 headless runtime for Jenkins.
echo "==> Step 4: Installing OpenJDK 21 (headless)..."
apt-get install -y openjdk-21-jre-headless

# 5. Install Jenkins from the official Debian stable repository.
echo "==> Step 5: Installing Jenkins..."
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key -o /etc/apt/keyrings/jenkins-keyring.asc
chmod a+r /etc/apt/keyrings/jenkins-keyring.asc
cat >/etc/apt/sources.list.d/jenkins.list <<'EOF'
deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/
EOF

apt-get update -y
apt-get install -y jenkins

# 6. Grant Docker access to both jenkins and ubuntu users.
echo "==> Step 6: Adding jenkins and ubuntu users to the docker group..."
if id jenkins >/dev/null 2>&1; then
    usermod -aG docker jenkins
fi
if id ubuntu >/dev/null 2>&1; then
    usermod -aG docker ubuntu
fi

# 7. Create the production config directory owned by jenkins.
echo "==> Step 7: Preparing /opt/expense-tracker..."
mkdir -p /opt/expense-tracker
chown jenkins:jenkins /opt/expense-tracker
chmod 755 /opt/expense-tracker

# 8. Tune Jenkins for a 1 GB t3.micro: max heap 384m and 1 build executor.
echo "==> Step 8: Configuring Jenkins heap (384m) and single executor..."
mkdir -p /etc/systemd/system/jenkins.service.d
cat >/etc/systemd/system/jenkins.service.d/override.conf <<'EOF'
[Service]
Environment="JAVA_OPTS=-Djava.awt.headless=true -Xmx384m -Xms128m"
EOF

mkdir -p /var/lib/jenkins/init.groovy.d
cat >/var/lib/jenkins/init.groovy.d/set-executors.groovy <<'EOF'
import jenkins.model.Jenkins

Jenkins.instance.setNumExecutors(1)
Jenkins.instance.save()
EOF
chown -R jenkins:jenkins /var/lib/jenkins/init.groovy.d

systemctl daemon-reload
systemctl enable jenkins
systemctl restart jenkins

# 9. Print summary and initial admin password location.
echo ""
echo "================================================================"
echo "Server setup complete!"
echo "================================================================"
echo "Docker:       $(docker --version)"
echo "Compose:      $(docker compose version)"
echo "Java:         $(java -version 2>&1 | head -n1)"
echo "Jenkins:      $(systemctl is-active jenkins)"
echo "App dir:      /opt/expense-tracker (owner: jenkins:jenkins)"
echo "Swap:"
swapon --show
echo ""
echo "Initial Jenkins admin password is stored at:"
echo "  /var/lib/jenkins/secrets/initialAdminPassword"
if [ -f /var/lib/jenkins/secrets/initialAdminPassword ]; then
    echo "Run: sudo cat /var/lib/jenkins/secrets/initialAdminPassword"
else
    echo "It will appear a few seconds after Jenkins finishes starting."
fi
echo ""
echo "NOTE: Log out and SSH back in so the 'ubuntu' user picks up the docker group."
