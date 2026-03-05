# terraform/main.tf

terraform {
  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.0"
    }
  }
}

provider "digitalocean" {
  token = var.do_token
}

# ── SSH Key ──────────────────────────────────────────────
data "digitalocean_ssh_key" "default" {
  name = var.ssh_key_name
}

# ── Node definitions ─────────────────────────────────────
locals {
  # All possible nodes
  all_nodes = {
    new-york = {
      region = "nyc3"
      size   = "s-1vcpu-2gb"
      role   = "compositor"
    }
    amsterdam = {
      region = "ams3"
      size   = "s-1vcpu-1gb"
      role   = "sky"
    }
    singapore = {
      region = "sgp1"
      size   = "s-1vcpu-1gb"
      role   = "weather"
    }
    bangalore = {
      region = "blr1"
      size   = "s-1vcpu-1gb"
      role   = "lighting"
    }
    sydney = {
      region = "syd1"
      size   = "s-1vcpu-1gb"
      role   = "aurora"
    }
    san-francisco = {
      region = "sfo3"
      size   = "s-1vcpu-1gb"
      role   = "seismic"
    }
  }

  # If new_york_tailscale_ip is provided, skip provisioning New York —
  # it's already running as a standalone server
  nodes_to_provision = var.new_york_tailscale_ip != null
    ? { for k, v in local.all_nodes : k => v if k != "new-york" }
    : local.all_nodes

  # COMPOSITOR_HOST injected into each node's .env:
  # - Standalone New York: use the provided Tailscale IP directly (no manual update needed)
  # - Terraform-managed New York: use public IP initially, swap for Tailscale IP after first boot
  compositor_host = var.new_york_tailscale_ip != null
    ? var.new_york_tailscale_ip
    : try(digitalocean_droplet.nodes["new-york"].ipv4_address, "")
}

# ── Droplets ─────────────────────────────────────────────
resource "digitalocean_droplet" "nodes" {
  for_each = local.nodes_to_provision

  name     = "terra-viva-${each.key}"
  region   = each.value.region
  size     = each.value.size
  image    = "ubuntu-24-04-x64"
  ssh_keys = [data.digitalocean_ssh_key.default.id]

  user_data = templatefile(
    "${path.module}/templates/cloud-init.yml.tpl",
    {
      node_name          = each.key
      role               = each.value.role
      repo_url           = var.repo_url
      redis_password     = var.redis_password
      ssh_public_key     = var.ssh_public_key
      deploy_private_key = var.deploy_private_key
      deploy_public_key  = var.deploy_public_key
      tailscale_auth_key = var.tailscale_auth_key
      # New York specific — only relevant when New York is provisioned by Terraform
      domain             = each.key == "new-york" ? var.domain : ""
      acme_email         = each.key == "new-york" ? var.acme_email : ""
      port               = each.key == "new-york" ? "3000" : ""
      # All other nodes use the resolved compositor_host
      compositor_host    = each.key == "new-york" ? "" : local.compositor_host
    }
  )

  tags = ["terra-viva", each.value.role]

  lifecycle {
    prevent_destroy = false
  }
}

# ── Firewall ─────────────────────────────────────────────
resource "digitalocean_firewall" "terra_viva" {
  name = "terra-viva-firewall"

  # Only applies to Terraform-provisioned droplets
  # Standalone New York manages its own firewall
  droplet_ids = [for d in digitalocean_droplet.nodes : d.id]

  # SSH (22) intentionally omitted — use Tailscale for all SSH access

  # HTTP — Traefik on New York redirects to HTTPS
  inbound_rule {
    protocol         = "tcp"
    port_range       = "80"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }

  # HTTPS — public access to Terra Viva
  inbound_rule {
    protocol         = "tcp"
    port_range       = "443"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }

  # Tailscale UDP — for direct peer connections
  inbound_rule {
    protocol         = "udp"
    port_range       = "41641"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }

  # Redis (6379) intentionally omitted — travels over Tailscale only

  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }

  outbound_rule {
    protocol              = "udp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }

  outbound_rule {
    protocol              = "icmp"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

# ── Project grouping ──────────────────────────────────────
resource "digitalocean_project" "terra_viva" {
  name        = "Terra Viva"
  description = "Distributed generative art installation"
  purpose     = "Other"
  environment = "Production"

  resources = [for d in digitalocean_droplet.nodes : d.urn]
}
