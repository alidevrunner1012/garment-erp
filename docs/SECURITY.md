# Security Hardening

## OWASP ASVS L2 controls applied

- bcrypt password cost 12 for staff and customer identities.
- JWT issuer secrets require at least 32 characters in non-test boot.
- Staff and customer tokens carry audiences and staff token versions.
- Office and customer routes re-read users/DB identity on each request.
- Customer mutation routes require CSRF for same-origin cookie sessions.
- Legacy mutation bodies are strip-whitelisted in master create/update paths.
- Search regex inputs are escaped and capped.
- NoSQL operator keys beginning `$` or containing `.` are removed before route processing.
- JSON request and URL-encoded limits are 1 MB.
- Demo credentials are hidden in production frontend builds.
- Production seed/load scripts refuse `NODE_ENV=production`.
- Legacy 401 handling remains unchanged; Factory/Customer/Office use portal-specific sessions.
- Helmet, CORS, rate limiting and append-only audit logs remain enabled.

## Residual operational controls

- Deploy TLS and same-origin reverse proxy before enabling customer cookies.
- Configure SMTP only for an approved mail provider.
- Review and rotate JWT secrets and customer reset secrets.
- Run dependency audit and index verification before deployment.
