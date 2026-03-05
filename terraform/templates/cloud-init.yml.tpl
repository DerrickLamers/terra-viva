#cloud-config
# terraform/templates/cloud-init.yml.tpl
# Runs once on first boot of each droplet
# Hardens: new user, disable root SSH, auto-updates, fail2ban, swap, hostname
# Networking: Tailscale mesh — Redis and SSH travel over private network

# ── Hostname ─────────────────────────────────────────────
hostname: terra-viva-${node_name}
fqdn: terra-viva-${node_name}

# ── New admin user ───────────────────────────────────────
users:
  - name: terra
    gecos: Terra Viva
    groups: sudo, docker
    shell: /bin/bash
    sudo: ALL=(ALL) NOPASSWD:ALL
    ssh_authorized_keys:
      - ${ssh_public_key}

# ── Packages ─────────────────────────────────────────────
package_update: true
package_upgrade: true

packages:
  - curl
  - git
  - ufw
  - fail2ban
  - unattended-upgrades

# ── Config files written before runcmd ───────────────────
write_files:
  # ── Auto security updates ────────────────────────────────
  - path: /etc/apt/apt.conf.d/20auto-upgrades
    content: |
      APT::Periodic::Update-Package-Lists "1";
      APT::Periodic::Unattended-Upgrade "1";
      APT::Periodic::AutocleanInterval "7";

  - path: /etc/apt/apt.conf.d/50unattended-upgrades
    content: |
      Unattended-Upgrade::Allowed-Origins {
        "$${distro_id}:$${distro_codename}-security";
      };
      Unattended-Upgrade::Automatic-Reboot "false";
      Unattended-Upgrade::Remove-Unused-Dependencies "true";

  # ── Fail2ban ─────────────────────────────────────────────
  - path: /etc/fail2ban/jail.local
    content: |
      [DEFAULT]
      bantime  = 1h
      findtime = 10m
      maxretry = 5
      backend  = systemd

      [sshd]
      enabled  = true
      port     = ssh
      logpath  = %(sshd_log)s

  # ── Deploy key (read-only access to private repo) ────────
  - path: /home/terra/.ssh/terra_viva_deploy
    permissions: '0600'
    owner: terra:terra
    content: |
      ${indent(6, deploy_private_key)}

  - path: /home/terra/.ssh/terra_viva_deploy.pub
    permissions: '0644'
    owner: terra:terra
    content: |
      ${deploy_public_key}

  # ── SSH config — use deploy key for git host ─────────────
  - path: /home/terra/.ssh/config
    permissions: '0600'
    owner: terra:terra
    content: |
      Host github.com
        IdentityFile ~/.ssh/terra_viva_deploy
        StrictHostKeyChecking no
      Host gitlab.com
        IdentityFile ~/.ssh/terra_viva_deploy
        StrictHostKeyChecking no

runcmd:
  # ── Swap (1GB) ───────────────────────────────────────────
  - fallocate -l 1G /swapfile
  - chmod 600 /swapfile
  - mkswap /swapfile
  - swapon /swapfile
  - echo '/swapfile none swap sw 0 0' >> /etc/fstab
  - sysctl vm.swappiness=10
  - echo 'vm.swappiness=10' >> /etc/sysctl.conf

  # ── Harden SSH ───────────────────────────────────────────
  - sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
  - sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
  - sed -i 's/^#\?PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config
  - systemctl restart sshd

  # ── Install Docker ───────────────────────────────────────
  - curl -fsSL https://get.docker.com | sh
  - systemctl enable docker
  - systemctl start docker

  # ── Install Tailscale ────────────────────────────────────
  - curl -fsSL https://tailscale.com/install.sh | sh
  - systemctl enable tailscaled
  - systemctl start tailscaled
  # Join tailnet with auth key — hostname matches droplet name
  - tailscale up --authkey=${tailscale_auth_key} --hostname=terra-viva-${node_name}

  # ── Start fail2ban ───────────────────────────────────────
  - systemctl enable fail2ban
  - systemctl start fail2ban

  # ── Clone private repo using deploy key ──────────────────
  - sudo -u terra git clone ${repo_url} /opt/terra-viva
  - chown -R terra:terra /opt/terra-viva

  # ── Write .env for this node ─────────────────────────────
  # Note: compositor_host uses public IP at provision time.
  # After first boot, update to Tailscale IP (100.x.x.x) for
  # fully private Redis traffic — see DEPLOYMENT-TERRAFORM.md
  - |
    %{ if node_name == "new-york" ~}
    cat > /opt/terra-viva/nodes/${node_name}/.env << 'EOF'
    REDIS_PASSWORD=${redis_password}
    PORT=${port}
    DOMAIN=${domain}
    ACME_EMAIL=${acme_email}
    EOF
    %{ else ~}
    cat > /opt/terra-viva/nodes/${node_name}/.env << 'EOF'
    COMPOSITOR_HOST=${compositor_host}
    REDIS_PORT=6379
    REDIS_PASSWORD=${redis_password}
    EOF
    %{ endif ~}

  # ── Start containers ─────────────────────────────────────
  - cd /opt/terra-viva/nodes/${node_name} && sudo -u terra docker compose up -d --build

  # ── UFW firewall ─────────────────────────────────────────
  - ufw --force enable
  - ufw allow ssh
  %{ if node_name == "new-york" ~}
  - ufw allow 80/tcp
  - ufw allow 443/tcp
  %{ endif ~}
  # Allow Tailscale
  - ufw allow in on tailscale0
  - ufw allow 41641/udp

final_message: |
  Terra Viva node '${node_name}' (${role}) is up after $UPTIME seconds.
  Login: ssh terra@<tailscale-ip>  or  ssh terra@<public-ip>
  Tailscale IP: run 'tailscale ip' to find this node's private IP
