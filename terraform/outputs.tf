# terraform/outputs.tf

output "node_ips" {
  description = "Public IP addresses of all Terraform-provisioned Terra Viva nodes"
  value = {
    for name, droplet in digitalocean_droplet.nodes :
    name => droplet.ipv4_address
  }
}

output "new_york_ip" {
  description = "New York (compositor) IP — point your domain here. Shows Tailscale IP if standalone, public IP if provisioned by Terraform."
  value       = var.new_york_tailscale_ip != null ? var.new_york_tailscale_ip : digitalocean_droplet.nodes["new-york"].ipv4_address
}

output "site_url" {
  description = "Terra Viva public URL"
  value       = "https://${var.domain}"
}
