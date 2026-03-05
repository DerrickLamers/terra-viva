# Terra Viva — Deployment Guide (Terraform)

Terraform provisions all 6 droplets, configures the firewall, and bootstraps
each node automatically via cloud-init. Once `terraform apply` completes the
entire system is running — no manual SSH required.

---

## Architecture

```
Node 1 — New York       → Traefik + Redis + Compositor + Terrain daemon
Node 2 — Amsterdam      → Sky & Clouds daemon
Node 3 — Singapore      → Weather Systems daemon
Node 4 — Bangalore      → Lighting & Color daemon
Node 5 — Sydney         → Aurora & Atmosphere daemon
Node 6 — San Francisco  → Seismic Activity daemon
```

---

## Prerequisites

- A DigitalOcean account with an API token with the following permissions:
  - Droplets — read/write
  - SSH Keys — read
  - Projects — read/write
  - Firewalls — read/write
  - Tags — read/write
- An SSH key uploaded to your DigitalOcean account (Settings → Security)
- A domain name you can point to the New York droplet
- Terraform installed locally

```bash
brew install terraform    # macOS
sudo apt install terraform  # Ubuntu
```

---

## Step 1: Generate a deploy key

The deploy key gives each droplet read-only access to your private repo without exposing your personal SSH key.

```bash
# Generate a dedicated deploy key pair
ssh-keygen -t ed25519 -f ~/.ssh/terra_viva_deploy -C "terra-viva-deploy" -N ""
```

Add the public key to your repo:
- **GitHub** → repo Settings → Deploy keys → Add deploy key → paste `~/.ssh/terra_viva_deploy.pub` → Allow read access only
- **GitLab** → repo Settings → Repository → Deploy keys → paste public key

---

## Step 2: Push your code to a private git repo

Terraform's cloud-init script clones the repo on each droplet on first boot,
so the code needs to be in a git repo accessible from the internet.

```bash
cd terra-viva
git init
git add .
git commit -m "initial commit"
git remote add origin https://github.com/you/terra-viva.git
git push -u origin main
```

Make sure `terraform.tfvars` and all `.env` files are in `.gitignore` — they
are already excluded by the provided `.gitignore`.

---

## Step 3: Generate a Tailscale auth key

The auth key lets each droplet join your Tailscale network automatically on first boot without manual approval.

1. Go to [https://login.tailscale.com/admin/settings/keys](https://login.tailscale.com/admin/settings/keys)
2. Click **Generate auth key**
3. Check **Reusable** (so all 6 nodes can use the same key) and **Ephemeral** (nodes auto-remove from tailnet if they go offline)
4. Copy the key and paste it into `terraform.tfvars` as `tailscale_auth_key`

After `terraform apply`, all 6 nodes will appear in your Tailscale dashboard as:
- `terra-viva-new-york`
- `terra-viva-amsterdam`
- `terra-viva-singapore`
- `terra-viva-bangalore`
- `terra-viva-sydney`
- `terra-viva-san-francisco`

**Scenario A (standalone New York):** No action needed — Terraform injected your Tailscale IP directly into each node's `.env` at boot. Redis traffic is already private.

**Scenario B (Terraform-managed New York):** At provision time `COMPOSITOR_HOST` is set to New York's public IP since Tailscale hasn't joined yet. Once all nodes are up, update each node to use New York's Tailscale IP instead:

```bash
# Find New York's Tailscale IP
ssh terra@<new-york-tailscale-or-public-ip> "tailscale ip"

# Update each other node's .env and restart
for node in amsterdam singapore bangalore sydney san-francisco; do
  ssh terra@<$node-ip> "sed -i 's/COMPOSITOR_HOST=.*/COMPOSITOR_HOST=100.x.x.x/' /opt/terra-viva/nodes/$node/.env"
  ssh terra@<$node-ip> "cd /opt/terra-viva/nodes/$node && docker compose up -d"
done
```

---

## Step 4: Configure Terraform

```bash
cd terra-viva/terraform
cp terraform.tfvars.example terraform.tfvars
nano terraform.tfvars
```

Fill in all values. The key decision is how New York is handled:

**Scenario A — Standalone New York (existing server with Tailscale):**
Set `new_york_tailscale_ip` to your existing server's Tailscale IP. Terraform provisions only the other 5 nodes and injects the Tailscale IP directly into each node's `.env` at boot — no manual update step needed after.

```hcl
new_york_tailscale_ip = "100.x.x.x"   # your existing server's Tailscale IP
```

**Scenario B — Terraform manages New York:**
Leave `new_york_tailscale_ip` commented out. Terraform provisions all 6 nodes. After first boot you'll update `COMPOSITOR_HOST` on each node to New York's Tailscale IP (see Step 6).

```hcl
# new_york_tailscale_ip = null   # commented out = Terraform provisions New York
```

---

## Step 5: Set up New York (Scenario A only)

**If using a standalone New York**, bring it up before running Terraform. The other 5 nodes will try to connect to Redis immediately on boot — if New York isn't ready they'll sit in a restart loop until it is.

```bash
ssh terra@<new-york-tailscale-ip>
git clone git@github.com:you/terra-viva.git /opt/terra-viva
cd /opt/terra-viva/nodes/new-york
cp .env.example .env
nano .env                          # fill in REDIS_PASSWORD, PORT, DOMAIN, ACME_EMAIL
docker compose up -d --build
docker compose ps                  # verify all 4 containers are running
```

Once New York is up and Redis is accepting connections, proceed to Step 6.

**If Terraform is provisioning New York (Scenario B)**, skip this step — Terraform handles everything.

---

## Step 6: Point your domain

Create an A record pointing your domain to the New York droplet IP.

- **Scenario A** — you already know New York's IP, set the A record now and wait for DNS to propagate before running Terraform
- **Scenario B** — run `terraform apply` once first to get the IP from the `new_york_ip` output, then set the A record

```bash
# Verify DNS has propagated
dig your-domain.com
```

---

## Step 7: Run Terraform

```bash
terraform init
terraform apply
```

---

## Step 8: Verify everything is running

Cloud-init runs in the background on each droplet after first boot. Give it
~5 minutes to install Docker, clone the repo, and start the containers.

```bash
# Check cloud-init progress on any droplet
ssh terra@<droplet-tailscale-ip> "tail -f /var/log/cloud-init-output.log"

# Check containers on any node
ssh terra@<droplet-tailscale-ip> "cd /opt/terra-viva/nodes/<node> && docker compose ps"
```

Once DNS has propagated, your site will be live at `https://your-domain.com`
with a valid Let's Encrypt certificate provisioned automatically by Traefik.

---

## Estimated cost

| Node | Region | Size | Monthly |
|---|---|---|---|
| New York | nyc3 | 2GB / 1 vCPU | $12 |
| Amsterdam | ams3 | 1GB / 1 vCPU | $6 |
| Singapore | sgp1 | 1GB / 1 vCPU | $6 |
| Bangalore | blr1 | 1GB / 1 vCPU | $6 |
| Sydney | syd1 | 1GB / 1 vCPU | $6 |
| San Francisco | blr1 | 1GB / 1 vCPU | $6 |
| **Total** | | | **$42/mo** |

---

## Tearing everything down

```bash
terraform destroy
```

This removes all 6 droplets, the firewall, and the DO project grouping.

---

## Adding future data sources

The pattern for any new data feed:
1. Create `nodes/<city>/index.js`
2. Add a new channel to `shared/config.js`
3. Subscribe in `compositor/index.js`
4. Render the layer in `public/index.html`
5. Add the new node to `terraform/main.tf` locals
6. `git push` and `terraform apply` — the new droplet provisions itself

---

## Running additional containers on any node

Each droplet has Docker running with plenty of headroom. To add a container
to any node, add it as a service in that node's `docker-compose.yml`, push
to git, SSH in, and run:

```bash
cd /opt/terra-viva/nodes/<node>
git pull
docker compose up -d
```

For services that need to be publicly accessible on Node 1, just add Traefik
labels — no config files to edit:

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`myapp.your-domain.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```
