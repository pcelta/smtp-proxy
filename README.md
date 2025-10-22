# Notification Proxy

A notification proxy server that forwards emails to AWS SES (production) or MailHog (local development).

## Features

- Accept incoming SMTP connections
- Forward emails to AWS SES using IAM role authentication
- Support MailHog for local development and testing
- SMTP authentication support
- HTTP health check endpoint for container orchestration
- TypeScript implementation with full type safety
- Structured logging with Winston
- Docker support

## Architecture

```
SMTP Client → Notification Proxy (Port 2525) → AWS SES / MailHog
```

The proxy accepts standard SMTP connections and forwards emails using either:
- **AWS SES**: Production environment with IAM role authentication
- **MailHog**: Local development with web UI for email inspection

## Installation

```bash
npm install
```

## Configuration

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
```

### Environment Variables

#### General
- `NODE_ENV`: Environment (development/production)
- `MAILER_TYPE`: Backend to use (`ses` or `mailhog`)
- `LOG_LEVEL`: Logging level (debug/info/warn/error)

#### SMTP Server
- `SMTP_HOST`: Server bind address (default: `0.0.0.0`)
- `SMTP_PORT`: Server port (default: `2525`)
- `SMTP_SECURE`: Enable TLS (default: `false`)
- `SMTP_AUTH_REQUIRED`: Require authentication (default: `false`)
- `SMTP_AUTH_USER`: SMTP authentication username
- `SMTP_AUTH_PASS`: SMTP authentication password

#### HTTP Server
- `HTTP_HOST`: HTTP server bind address (default: `0.0.0.0`)
- `HTTP_PORT`: HTTP server port (default: `3000`)

#### MailHog (Development)
- `MAILHOG_HOST`: MailHog server host (default: `localhost`)
- `MAILHOG_PORT`: MailHog SMTP port (default: `1025`)

#### AWS SES (Production)
- `AWS_REGION`: AWS region (default: `us-east-1`)
- `SES_CONFIGURATION_SET`: SES configuration set name
- `SES_SOURCE_ARN`: SES source ARN
- `SES_FROM_ARN`: SES from ARN
- `SES_RETURN_PATH_ARN`: SES return path ARN

## Usage

### Development (with MailHog)

Start MailHog:
```bash
docker-compose up -d mailhog
```

Start the proxy:
```bash
npm run dev
```

Access MailHog web UI at http://localhost:8025

### Production (with AWS SES)

Build the project:
```bash
npm run build
```

Start the proxy:
```bash
MAILER_TYPE=ses npm start
```

### Docker Compose

Start both MailHog and the proxy:
```bash
docker-compose up
```

## Health Check

The proxy exposes an HTTP health check endpoint for container orchestration (ECS, Kubernetes, etc.):

```bash
# Check service health
curl http://localhost:80/health/check
```

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2025-10-22T03:16:39.783Z",
  "checks": {
    "mailer": "ok"
  }
}
```

**Status Codes:**
- `200`: Service is healthy
- `503`: Service is unhealthy or degraded

**ECS Health Check Configuration:**
```json
{
  "healthCheck": {
    "command": ["CMD-SHELL", "curl -f http://localhost:80/health/check || exit 1"],
    "interval": 30,
    "timeout": 5,
    "retries": 3,
    "startPeriod": 60
  }
}
```

## Testing

Send a test email using any SMTP client:

```bash
# Using swaks (with authentication)
swaks --to recipient@example.com \
      --from sender@example.com \
      --server localhost:2525 \
      --auth-user admin \
      --auth-password password123 \
      --body "Test email"

# Using telnet
telnet localhost 2525
EHLO localhost
AUTH LOGIN
<base64 encoded username>
<base64 encoded password>
MAIL FROM:<sender@example.com>
RCPT TO:<recipient@example.com>
DATA
Subject: Test
From: sender@example.com
To: recipient@example.com

Test message body.
.
QUIT
```


## AWS IAM Permissions

The proxy requires the following IAM permissions when using SES:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "ses:SendRawEmail"
      ],
      "Resource": "*"
    }
  ]
}
```

## Development

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Build
npm run build

# Run tests
npm test

# Lint
npm run lint

# Format
npm run format
```

## License

Copyright © 2025 Hello Molly. All rights reserved.

This software is proprietary and confidential. Unauthorized copying, distribution, modification, or use of this software, via any medium, is strictly prohibited.
