# AWS Setup Guide (Beginner-Friendly)

This guide covers everything you do **by hand** after your EC2 server (`ubuntu`, Ubuntu 26.04 LTS / 24.04 LTS, `t3.micro`, Elastic IP) and AWS RDS PostgreSQL 16 database (`expense-db`, database `expensedb`, user `expense_admin`) already exist in **ap-south-1 (Mumbai)**, with DuckDNS domain **`our-expense-tracker.duckdns.org`** pointing to your Elastic IP.

Make sure your EC2 Security Group allows these inbound TCP ports:
- **80** (`0.0.0.0/0`) — HTTP (used by Caddy for automatic Let's Encrypt certificates and redirecting HTTP → HTTPS)
- **443** (`0.0.0.0/0`) — HTTPS (public app traffic handled by Caddy)
- **22** (your IP only) — SSH
- **8080** (your IP and GitHub webhook IPs only) — Jenkins
- **3000** (your IP only) — Grafana (only when monitoring is enabled)

Every command block is labeled:
- **RUN ON: my laptop (PowerShell)**
- **RUN ON: the server (after ssh)**

Replace these placeholders before running commands:
- `<ELASTIC-IP>` — your EC2 Elastic IP (for example `13.232.10.20`)
- `<RDS-ENDPOINT>` — your RDS endpoint from AWS Console → RDS → Databases → `expense-db` → Connectivity & security

> **Security reminder:** Never commit `.env`, passwords, or `.pem` key files to GitHub. `.gitignore` already excludes `.env` and `*.pem`.

---

## 1. Copy `deploy/` to the server and run `setup-server.sh`

First, push your latest code to GitHub (`main` branch) so the server and Jenkins can pull it later.

**RUN ON: my laptop (PowerShell)**
```powershell
cd C:\dev\expense-tracker
git status
# Make sure no .env or .pem files appear, then commit and push to main:
git add .
git commit -m "Add INR currency, form fixes, login errors, and AWS deploy files"
git push origin main
```

Now copy the `deploy/` folder to the EC2 server using your SSH key.

**RUN ON: my laptop (PowerShell)**
```powershell
scp -i "$env:USERPROFILE\.ssh\expense-tracker-key.pem" -r C:\dev\expense-tracker\deploy ubuntu@<ELASTIC-IP>:/home/ubuntu/
```

Connect to the server over SSH.

**RUN ON: my laptop (PowerShell)**
```powershell
ssh -i "$env:USERPROFILE\.ssh\expense-tracker-key.pem" ubuntu@<ELASTIC-IP>
```

Run the one-time server setup script. It creates a 4 GB swap file, installs Docker Engine + Compose v2 (falling back to `docker.io` and `docker-compose-v2` if Docker's repo has no package for your Ubuntu release yet), installs Java 21, Jenkins (384 MB heap, 1 executor), and `postgresql-client`, adds `jenkins` and `ubuntu` to the `docker` group, and creates `/opt/expense-tracker`.

**RUN ON: the server (after ssh)**
```bash
cd /home/ubuntu/deploy
chmod +x setup-server.sh rollback.sh
sudo bash setup-server.sh
```

Log out and SSH back in so the `ubuntu` user picks up the new `docker` group.

**RUN ON: the server (after ssh)**
```bash
exit
```

**RUN ON: my laptop (PowerShell)**
```powershell
ssh -i "$env:USERPROFILE\.ssh\expense-tracker-key.pem" ubuntu@<ELASTIC-IP>
```

Quick sanity check that Docker works without `sudo`:

**RUN ON: the server (after ssh)**
```bash
docker --version
docker compose version
swapon --show
```

---

## 2. Test the RDS PostgreSQL connection

Use `psql` (installed by `setup-server.sh`) with `sslmode=require` to prove the EC2 server can reach your private RDS database. It will prompt you for the `expense_admin` password.

**RUN ON: the server (after ssh)**
```bash
psql "host=<RDS-ENDPOINT> port=5432 dbname=expensedb user=expense_admin sslmode=require" -c "SELECT version();"
```

If it prints the PostgreSQL 16 version line, the network, Security Group, credentials, and SSL are all working.

---

## 3. Create `/opt/expense-tracker/.env`

First generate a strong JWT secret (save the output to paste into `.env`).

**RUN ON: the server (after ssh)**
```bash
openssl rand -base64 48
```

Copy the template and open it in `nano`.

**RUN ON: the server (after ssh)**
```bash
sudo cp /home/ubuntu/deploy/env.server.example /opt/expense-tracker/.env
sudo nano /opt/expense-tracker/.env
```

Fill in these values:
- `DB_URL=jdbc:postgresql://<RDS-ENDPOINT>:5432/expensedb?sslmode=require`
- `DB_USER=expense_admin`
- `DB_PASSWORD=<YOUR-RDS-PASSWORD>`
- `JWT_SECRET=<OUTPUT-FROM-openssl-rand-base64-48>`
- `JWT_EXPIRATION_MINUTES=60`
- `CORS_ALLOWED_ORIGINS=https://our-expense-tracker.duckdns.org`

Save in `nano` with `Ctrl+O`, `Enter`, then exit with `Ctrl+X`.

Lock down permissions so only Jenkins (and root) can read the secrets file:

**RUN ON: the server (after ssh)**
```bash
sudo chown jenkins:jenkins /opt/expense-tracker/.env
sudo chmod 600 /opt/expense-tracker/.env
```

---

## 4. First manual deploy (before Jenkins)

Prove the app builds and runs end-to-end against RDS before setting up Jenkins.

**RUN ON: the server (after ssh)**
```bash
cd /home/ubuntu
rm -rf expense-tracker-manual
git clone https://github.com/Sujith-1Mulammagari/expense-tracker.git expense-tracker-manual
cd expense-tracker-manual

TAG="$(git rev-parse --short HEAD)"
echo "Building tag: ${TAG}"
docker build -t "expense-backend:${TAG}" ./backend
docker build -t "expense-frontend:${TAG}" ./frontend

TAG="${TAG}" docker compose -p expense-tracker -f docker-compose.prod.yml up -d
```

> On a 1 GB `t3.micro`, the first Docker build can take several minutes because Maven downloads dependencies. Thanks to the 4 GB swap file, it will finish even if it feels slow.

Wait ~40 seconds, then check health (run inside the backend container because only Caddy exposes ports 80 and 443) and running containers:

**RUN ON: the server (after ssh)**
```bash
docker compose -p expense-tracker -f docker-compose.prod.yml ps
docker compose -p expense-tracker -f docker-compose.prod.yml exec -T backend curl -fsS http://localhost:8080/actuator/health
```

Expected health output: `{"status":"UP"}`.

Now open your browser at `https://our-expense-tracker.duckdns.org`, register a user, and add an expense (amounts should display in `₹`). Caddy automatically obtains and renews the TLS certificate and persists it in the `caddy_data` and `caddy_config` Docker volumes.

> **Before opening HTTPS:** Ensure your EC2 Security Group has inbound **TCP port 443** open to `0.0.0.0/0` (along with **TCP port 80** for the Let's Encrypt challenge and HTTP → HTTPS redirect), and confirm `our-expense-tracker.duckdns.org` resolves to `<ELASTIC-IP>`.

---

## 5. Set up Jenkins

Get the initial Jenkins admin password from the server.

**RUN ON: the server (after ssh)**
```bash
sudo cat /var/lib/jenkins/secrets/initialAdminPassword
```

Then in your browser:
1. Open `http://<ELASTIC-IP>:8080` (remember: port 8080 is open only to your IP and GitHub webhook IPs).
2. Paste the initial admin password and click **Continue**.
3. Click **Install suggested plugins** and wait for it to finish.
4. Create your admin user (or continue as admin) and keep the suggested Jenkins URL `http://<ELASTIC-IP>:8080/`.
5. Go to **Manage Jenkins → Plugins → Available plugins**, search for **GitHub plugin** (if not already installed by suggested plugins), install it, and restart Jenkins if prompted.

---

## 6. Create the Jenkins Pipeline job

In Jenkins:
1. Click **New Item**.
2. Name: `expense-tracker`.
3. Select **Pipeline**, click **OK**.
4. Under **Build Triggers**, check **GitHub hook trigger for GITScm polling**.
5. Under **Pipeline**:
   - **Definition:** `Pipeline script from SCM`
   - **SCM:** `Git`
   - **Repository URL:** `https://github.com/Sujith-1Mulammagari/expense-tracker.git`
   - **Credentials:** `- none -` (the repo is public)
   - **Branch Specifier:** `*/main`
   - **Script Path:** `Jenkinsfile`
6. Click **Save**.
7. Click **Build Now** once to confirm the pipeline succeeds (Checkout → Backend Tests → Build Images → Deploy → Health Check → Cleanup).

---

## 7. Create the GitHub webhook

In GitHub:
1. Open https://github.com/Sujith-1Mulammagari/expense-tracker
2. Go to **Settings → Webhooks → Add webhook**.
3. **Payload URL:** `http://<ELASTIC-IP>:8080/github-webhook/` *(include the trailing slash `/`!)*
4. **Content type:** `application/json`
5. **Which events would you like to trigger this webhook?** Select **Just the push event**.
6. Make sure **Active** is checked, then click **Add webhook**.

Make sure your EC2 Security Group allows inbound TCP **8080** from GitHub's webhook IP ranges (you can fetch them from `https://api.github.com/meta` under the `"hooks"` list) as well as your own IP.

---

## 8. Verify automatic deployment on push

Make a tiny edit (for example, add a space or line to `README.md`), commit, and push:

**RUN ON: my laptop (PowerShell)**
```powershell
cd C:\dev\expense-tracker
git commit --allow-empty -m "Test Jenkins webhook auto-deploy"
git push origin main
```

Watch **Jenkins → `expense-tracker` → Builds**: a new build should start automatically within ~10–30 seconds and finish green. Check `https://our-expense-tracker.duckdns.org/actuator/health` afterwards.

---

## 9. Optional: Resize EC2 from `t3.micro` to `t3.medium` later

When you want faster builds or to turn on Prometheus & Grafana (`docker-compose.monitoring.yml`):

1. AWS Console → **EC2 → Instances** → select your instance.
2. **Instance state → Stop instance** (wait until state is `Stopped`).
3. **Actions → Instance settings → Change instance type**.
4. Select `t3.medium` (2 vCPU, 4 GB RAM) → **Apply**.
5. **Instance state → Start instance**.

**What stays the same:**
- Your EBS disk (swap file, Docker images, Jenkins config, `/opt/expense-tracker/.env`) stays intact.
- Your **Elastic IP** stays the exact same address.

After upgrading to `t3.medium`, you can optionally start monitoring:

**RUN ON: the server (after ssh)**
```bash
cd /home/ubuntu/expense-tracker-manual
git pull origin main
export GRAFANA_ADMIN_PASSWORD='<STRONG-PASSWORD>'
docker compose -p expense-tracker -f docker-compose.prod.yml -f docker-compose.monitoring.yml up -d
```

Then open Grafana at `http://<ELASTIC-IP>:3000` (port 3000 is open only to your IP).

---

## 10. Troubleshooting

### Webhook shows a red cross in GitHub
- Check **Settings → Webhooks → edit webhook → Recent Deliveries** to see the status code or error.
- **Timeout / connection failed:** Your EC2 Security Group is missing GitHub's webhook IP ranges on TCP port `8080`.
- **404 Not Found:** Make sure the Payload URL ends with `/github-webhook/` (including the trailing slash).
- **403 / No trigger:** Confirm the Jenkins job has **GitHub hook trigger for GITScm polling** checked and has been run manually at least once.

### Jenkins cannot run `docker` ("permission denied")
**RUN ON: the server (after ssh)**
```bash
sudo usermod -aG docker jenkins
sudo systemctl restart jenkins
id jenkins
```

### HTTPS certificate or `https://our-expense-tracker.duckdns.org` fails to load
- Confirm EC2 Security Group allows **both TCP 80 and TCP 443** from `0.0.0.0/0`.
- Confirm `our-expense-tracker.duckdns.org` points to your current `<ELASTIC-IP>` in DuckDNS.
- Check Caddy logs:
  ```bash
  docker compose -p expense-tracker -f docker-compose.prod.yml logs --tail=100 caddy
  ```

### Health check fails during deploy (pipeline rolls back)
Inspect backend logs to see why the container did not report `{"status":"UP"}`:

**RUN ON: the server (after ssh)**
```bash
docker compose -p expense-tracker -f docker-compose.prod.yml ps
docker compose -p expense-tracker -f docker-compose.prod.yml logs --tail=100 backend
```

Common causes: wrong `DB_PASSWORD`, missing `?sslmode=require` in `DB_URL`, short `JWT_SECRET` (< 32 bytes), or RDS Security Group blocking the EC2 server.

### RDS connection refused or times out
- In AWS Console → **RDS → `expense-db` → Connectivity & security**, click the VPC Security Group.
- Ensure there is an **Inbound rule** for **PostgreSQL (TCP 5432)** whose source is your **EC2 instance's Security Group** (or private IP).
- Re-test with `psql` from Step 2.

### Out of memory during build or deploy
**RUN ON: the server (after ssh)**
```bash
free -h
swapon --show
docker system df
```

- Make sure the 4 GB swap file is active (`swapon --show`). If missing, re-run `sudo bash /home/ubuntu/deploy/setup-server.sh`.
- Remove unused Docker build cache if disk/memory is tight: `docker builder prune -f && docker image prune -f`.
- Keep `docker-compose.monitoring.yml` stopped on `t3.micro`.

### SSH stops working because my home IP changed
Your ISP occasionally assigns you a new public IP address.
1. Open Google or `https://checkip.amazonaws.com` to see your new IP.
2. AWS Console → **EC2 → Security Groups** → select your EC2 Security Group → **Edit inbound rules**.
3. Update the **SSH (22)**, **Jenkins (8080)**, and **Grafana (3000)** rules to your new `<NEW-IP>/32` and click **Save rules**.

---

## 11. Cost and Shutdown Checklist

- **When not working on the project:**
  - **Stop** the EC2 instance (AWS Console → EC2 → Instance state → Stop instance) so you stop paying for compute. Your disk and Elastic IP stay attached.
  - Note: AWS charges a small hourly fee for an Elastic IP whether attached to a stopped instance or unassociated.
- **When you are completely finished with the project:**
  - **Terminate** the EC2 instance.
  - **Release** the Elastic IP (EC2 → Network & Security → Elastic IPs → Actions → Release).
  - **Delete** the RDS instance `expense-db` (uncheck final snapshot if you do not need backups).
  - Confirm nothing remains under **EC2**, **RDS**, **Elastic IPs**, or **Volumes** in region `ap-south-1`.
- **Always set a Budget Alert:**
  - AWS Console → **Billing and Cost Management → Budgets → Create budget** (Monthly cost budget, e.g., `$5` or `$10`, with an email alert at 80% and 100%).
