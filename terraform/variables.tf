# terraform/variables.tf

variable "do_token" {
  description = "DigitalOcean API token"
  type        = string
  sensitive   = true
}

variable "ssh_key_name" {
  description = "Name of the SSH key already uploaded to your DigitalOcean account"
  type        = string
}

variable "ssh_public_key" {
  description = "Your SSH public key content (e.g. contents of ~/.ssh/id_ed25519.pub) — injected into the terra user's authorized_keys on each droplet"
  type        = string
}

variable "repo_url" {
  description = "Git repo SSH URL for the terra-viva project (e.g. git@github.com:you/terra-viva.git)"
  type        = string
}

variable "deploy_private_key" {
  description = "Contents of the deploy private key (~/.ssh/terra_viva_deploy) — grants read-only access to the private repo"
  type        = string
  sensitive   = true
}

variable "deploy_public_key" {
  description = "Contents of the deploy public key (~/.ssh/terra_viva_deploy.pub) — add this to your repo's deploy keys in GitHub/GitLab"
  type        = string
}

variable "new_york_tailscale_ip" {
  description = "Tailscale IP of an existing standalone New York server (e.g. 100.x.x.x). If set, Terraform skips provisioning New York and uses this IP as COMPOSITOR_HOST on all other nodes. Leave unset to have Terraform provision New York."
  type        = string
  default     = null
}

variable "new_york_public_ip_override" {
  description = "Scenario B only — after first apply, set this to New York's provisioned public IP so other nodes get the correct COMPOSITOR_HOST if they are ever reprovisioned. Leave null on first apply."
  type        = string
  default     = null
}

variable "tailscale_auth_key" {
  description = "Tailscale reusable auth key — generate at https://login.tailscale.com/admin/settings/keys. Use a reusable, ephemeral key so nodes join automatically."
  type        = string
  sensitive   = true
}

variable "redis_password" {
  description = "Password for the Redis instance on Node 1"
  type        = string
  sensitive   = true
}

variable "domain" {
  description = "Domain name pointing to the New York droplet (e.g. terra-viva.yourdomain.com)"
  type        = string
}

variable "acme_email" {
  description = "Email address for Let's Encrypt certificate notifications"
  type        = string
}
