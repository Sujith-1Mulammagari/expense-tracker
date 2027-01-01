pipeline {
    agent any

    triggers {
        // Trigger automatically when GitHub sends a push webhook event.
        githubPush()
    }

    options {
        disableConcurrentBuilds()
        timestamps()
        timeout(time: 20, unit: 'MINUTES')
    }

    environment {
        APP_DIR        = '/opt/expense-tracker'
        COMPOSE_FILE   = 'docker-compose.prod.yml'
        COMPOSE_PROJ   = 'expense-tracker'
        BACKEND_IMAGE  = 'expense-backend'
        FRONTEND_IMAGE = 'expense-frontend'
        KEEP_TAGS      = '3'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                script {
                    // Use the short git commit SHA as an immutable Docker image tag.
                    env.TAG = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
                    echo "Building commit tag: ${env.TAG} (branch: ${env.BRANCH_NAME ?: 'main'})"
                }
            }
        }

        stage('Backend Tests') {
            steps {
                // The server has no Maven installed, so run integration tests inside a container.
                // A named Docker volume caches ~/.m2 dependencies between builds.
                sh '''#!/usr/bin/env bash
                    set -euo pipefail
                    docker run --rm \
                      -v "${WORKSPACE}/backend:/app" \
                      -v "expense-tracker-m2-cache:/root/.m2" \
                      -w /app \
                      maven:3.9-eclipse-temurin-21 \
                      mvn -B test
                '''
            }
        }

        stage('Build Images') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
                }
            }
            steps {
                sh '''#!/usr/bin/env bash
                    set -euo pipefail
                    docker build -t "${BACKEND_IMAGE}:${TAG}" ./backend
                    docker build -t "${FRONTEND_IMAGE}:${TAG}" ./frontend
                '''
            }
        }

        stage('Deploy') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
                }
            }
            steps {
                sh '''#!/usr/bin/env bash
                    set -euo pipefail

                    # Fail early if the server secrets file has not been created yet.
                    if [ ! -f "${APP_DIR}/.env" ]; then
                        echo "ERROR: ${APP_DIR}/.env not found. Create it using deploy/env.server.example." >&2
                        exit 1
                    fi

                    # Save the currently running backend image tag so rollback.sh can restore it.
                    CURRENT_IMAGE="$(docker ps --filter "label=com.docker.compose.project=${COMPOSE_PROJ}" --filter "label=com.docker.compose.service=backend" --format '{{.Image}}' | head -n1 || true)"
                    if [ -n "${CURRENT_IMAGE}" ] && [[ "${CURRENT_IMAGE}" == *:* ]]; then
                        CURRENT_TAG="${CURRENT_IMAGE##*:}"
                        echo "${CURRENT_TAG}" > "${APP_DIR}/.last_good_tag"
                        echo "Saved previous running tag to ${APP_DIR}/.last_good_tag: ${CURRENT_TAG}"
                    elif [ -f "${APP_DIR}/.current_tag" ]; then
                        cp "${APP_DIR}/.current_tag" "${APP_DIR}/.last_good_tag"
                        echo "Saved previous tag from .current_tag: $(cat "${APP_DIR}/.last_good_tag")"
                    else
                        echo "No previous running tag found (first deployment)."
                    fi

                    # Deploy the new image tag without rebuilding on the server.
                    TAG="${TAG}" docker compose -p "${COMPOSE_PROJ}" -f "${COMPOSE_FILE}" up -d --remove-orphans
                    echo "${TAG}" > "${APP_DIR}/.current_tag"
                '''
            }
        }

        stage('Health Check') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
                }
            }
            steps {
                script {
                    def healthy = sh(
                        returnStatus: true,
                        script: '''#!/usr/bin/env bash
                            set -euo pipefail
                            # Retry for up to 90 seconds (18 attempts x 5 seconds).
                            for i in $(seq 1 18); do
                                BODY="$(docker compose -p "${COMPOSE_PROJ}" -f "${COMPOSE_FILE}" exec -T backend curl -fsS http://localhost:8080/actuator/health || true)"
                                if echo "${BODY}" | grep -q '"status"[[:space:]]*:[[:space:]]*"UP"'; then
                                    echo "Health check PASSED on attempt ${i}: ${BODY}"
                                    exit 0
                                fi
                                echo "Attempt ${i}/18: waiting for app health (got: ${BODY:-no response})..."
                                sleep 5
                            done
                            echo "ERROR: Health check failed after 90 seconds." >&2
                            exit 1
                        '''
                    )

                    if (healthy != 0) {
                        echo 'Health check failed — running deploy/rollback.sh...'
                        sh '''#!/usr/bin/env bash
                            set -euo pipefail
                            chmod +x deploy/rollback.sh
                            bash deploy/rollback.sh
                        '''
                        error("Deployment failed health check for tag ${env.TAG}; rolled back to previous tag.")
                    }
                }
            }
        }

        stage('Cleanup') {
            when {
                anyOf {
                    branch 'main'
                    expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
                }
            }
            steps {
                sh '''#!/usr/bin/env bash
                    set -euo pipefail
                    # Keep the newest ${KEEP_TAGS} tags for each image and remove older unused ones.
                    for IMG in "${BACKEND_IMAGE}" "${FRONTEND_IMAGE}"; do
                        mapfile -t OLD_TAGS < <(
                            docker images "${IMG}" --format '{{.CreatedAt}}\t{{.Tag}}' \
                            | sort -r \
                            | awk -F'\t' '$2 != "<none>" {print $2}' \
                            | awk '!seen[$0]++' \
                            | tail -n +$((KEEP_TAGS + 1))
                        )
                        for OLD in "${OLD_TAGS[@]:-}"; do
                            if [ -n "${OLD}" ] && [ "${OLD}" != "${TAG}" ]; then
                                echo "Removing old image ${IMG}:${OLD}"
                                docker rmi "${IMG}:${OLD}" || true
                            fi
                        done
                    done
                    docker image prune -f || true
                '''
            }
        }
    }

    post {
        failure {
            echo 'Pipeline failed. Check console output and container logs (docker compose -p expense-tracker -f docker-compose.prod.yml logs).'
        }
        success {
            echo "Pipeline succeeded for tag ${env.TAG}."
        }
    }
}

// pipeline {
//     agent any

//     triggers {
//         // Trigger automatically when GitHub sends a push webhook event.
//         githubPush()
//     }

//     options {
//         disableConcurrentBuilds()
//         timestamps()
//         timeout(time: 20, unit: 'MINUTES')
//     }

//     environment {
//         APP_DIR        = '/opt/expense-tracker'
//         COMPOSE_FILE   = 'docker-compose.prod.yml'
//         COMPOSE_PROJ   = 'expense-tracker'
//         BACKEND_IMAGE  = 'expense-backend'
//         FRONTEND_IMAGE = 'expense-frontend'
//         KEEP_TAGS      = '3'
//     }

//     stages {
//         stage('Checkout') {
//             steps {
//                 checkout scm
//                 script {
//                     // Use the short git commit SHA as an immutable Docker image tag.
//                     env.TAG = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
//                     echo "Building commit tag: ${env.TAG} (branch: ${env.BRANCH_NAME ?: 'main'})"
//                 }
//             }
//         }

//         stage('Backend Tests') {
//             steps {
//                 // The server has no Maven installed, so run integration tests inside a container.
//                 // A named Docker volume caches ~/.m2 dependencies between builds.
//                 sh '''
//                     set -euo pipefail
//                     docker run --rm \
//                       -v "${WORKSPACE}/backend:/app" \
//                       -v "expense-tracker-m2-cache:/root/.m2" \
//                       -w /app \
//                       maven:3.9-eclipse-temurin-21 \
//                       mvn -B test
//                 '''
//             }
//         }

//         stage('Build Images') {
//             when {
//                 anyOf {
//                     branch 'main'
//                     expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
//                 }
//             }
//             steps {
//                 sh '''
//                     set -euo pipefail
//                     docker build -t "${BACKEND_IMAGE}:${TAG}" ./backend
//                     docker build -t "${FRONTEND_IMAGE}:${TAG}" ./frontend
//                 '''
//             }
//         }

//         stage('Deploy') {
//             when {
//                 anyOf {
//                     branch 'main'
//                     expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
//                 }
//             }
//             steps {
//                 sh '''
//                     set -euo pipefail

//                     # Fail early if the server secrets file has not been created yet.
//                     if [ ! -f "${APP_DIR}/.env" ]; then
//                         echo "ERROR: ${APP_DIR}/.env not found. Create it using deploy/env.server.example." >&2
//                         exit 1
//                     fi

//                     # Save the currently running backend image tag so rollback.sh can restore it.
//                     CURRENT_IMAGE="$(docker ps --filter "label=com.docker.compose.project=${COMPOSE_PROJ}" --filter "label=com.docker.compose.service=backend" --format '{{.Image}}' | head -n1 || true)"
//                     if [ -n "${CURRENT_IMAGE}" ] && [[ "${CURRENT_IMAGE}" == *:* ]]; then
//                         CURRENT_TAG="${CURRENT_IMAGE##*:}"
//                         echo "${CURRENT_TAG}" > "${APP_DIR}/.last_good_tag"
//                         echo "Saved previous running tag to ${APP_DIR}/.last_good_tag: ${CURRENT_TAG}"
//                     elif [ -f "${APP_DIR}/.current_tag" ]; then
//                         cp "${APP_DIR}/.current_tag" "${APP_DIR}/.last_good_tag"
//                         echo "Saved previous tag from .current_tag: $(cat "${APP_DIR}/.last_good_tag")"
//                     else
//                         echo "No previous running tag found (first deployment)."
//                     fi

//                     # Deploy the new image tag without rebuilding on the server.
//                     TAG="${TAG}" docker compose -p "${COMPOSE_PROJ}" -f "${COMPOSE_FILE}" up -d --remove-orphans
//                     echo "${TAG}" > "${APP_DIR}/.current_tag"
//                 '''
//             }
//         }

//         stage('Health Check') {
//             when {
//                 anyOf {
//                     branch 'main'
//                     expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
//                 }
//             }
//             steps {
//                 script {
//                     def healthy = sh(
//                         returnStatus: true,
//                         script: '''
//                             set -euo pipefail
//                             # Retry for up to 90 seconds (18 attempts x 5 seconds).
//                             for i in $(seq 1 18); do
//                                 BODY="$(docker compose -p "${COMPOSE_PROJ}" -f "${COMPOSE_FILE}" exec -T backend curl -fsS http://localhost:8080/actuator/health || true)"
//                                 if echo "${BODY}" | grep -q '"status"[[:space:]]*:[[:space:]]*"UP"'; then
//                                     echo "Health check PASSED on attempt ${i}: ${BODY}"
//                                     exit 0
//                                 fi
//                                 echo "Attempt ${i}/18: waiting for app health (got: ${BODY:-no response})..."
//                                 sleep 5
//                             done
//                             echo "ERROR: Health check failed after 90 seconds." >&2
//                             exit 1
//                         '''
//                     )

//                     if (healthy != 0) {
//                         echo 'Health check failed — running deploy/rollback.sh...'
//                         sh '''
//                             set -euo pipefail
//                             chmod +x deploy/rollback.sh
//                             bash deploy/rollback.sh
//                         '''
//                         error("Deployment failed health check for tag ${env.TAG}; rolled back to previous tag.")
//                     }
//                 }
//             }
//         }

//         stage('Cleanup') {
//             when {
//                 anyOf {
//                     branch 'main'
//                     expression { return (env.GIT_BRANCH ?: '').endsWith('/main') || (env.GIT_BRANCH ?: '') == 'main' }
//                 }
//             }
//             steps {
//                 sh '''
//                     set -euo pipefail
//                     # Keep the newest ${KEEP_TAGS} tags for each image and remove older unused ones.
//                     for IMG in "${BACKEND_IMAGE}" "${FRONTEND_IMAGE}"; do
//                         mapfile -t OLD_TAGS < <(
//                             docker images "${IMG}" --format '{{.CreatedAt}}\t{{.Tag}}' \
//                             | sort -r \
//                             | awk -F'\t' '$2 != "<none>" {print $2}' \
//                             | awk '!seen[$0]++' \
//                             | tail -n +$((KEEP_TAGS + 1))
//                         )
//                         for OLD in "${OLD_TAGS[@]:-}"; do
//                             if [ -n "${OLD}" ] && [ "${OLD}" != "${TAG}" ]; then
//                                 echo "Removing old image ${IMG}:${OLD}"
//                                 docker rmi "${IMG}:${OLD}" || true
//                             fi
//                         done
//                     done
//                     docker image prune -f || true
//                 '''
//             }
//         }
//     }

//     post {
//         failure {
//             echo 'Pipeline failed. Check console output and container logs (docker compose -p expense-tracker -f docker-compose.prod.yml logs).'
//         }
//         success {
//             echo "Pipeline succeeded for tag ${env.TAG}."
//         }
//     }
// }
