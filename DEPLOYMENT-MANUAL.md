# Terra Viva — Deployment Guide (Manual)

Step-by-step manual deployment for when you want full control over each
droplet. You'll SSH into each node individually and set it up yourself.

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

## Step 1: Provision droplets in DigitalOcean

Create 6 droplets manually in the DO dashboard:

| Node | Region | Size | Monthly |
|---|---|---|---|
| New York | nyc3 | 2GB / 1 vCPU | $12 |
| Amsterdam | ams3 | 1GB / 1 vCPU | $6 |
| Singapore | sgp1 | 1GB / 1 vCPU | $6 |
| Bangalore | blr1 | 1GB / 1 vCPU | $6 |
| Sydney | syd1 | 1GB / 1 vCPU | $6 |
| San Francisco | blr1 | 1GB / 1 vCPU | $6 |
| **Total** | | | **$42/mo** |

Use **Ubuntu 24.04 LTS** on all droplets. Add your SSH key during creation.

Note all 6 IP addresses once the droplets are created — you'll need them.

---

## Step 2: Configure the DigitalOcean firewall

In the DO dashboard, create a firewall and apply it to all 6 droplets with
these rules:

**Inbound:**
- SSH (port 22) → All IPv4, All IPv6
- HTTP (port 80) → All IPv4, All IPv6
- HTTPS (port 443) → All IPv4, All IPv6
- Custom TCP (port 6379) → the IP addresses of your other 5 droplets only

**Outbound:**
- All traffic → All IPv4, All IPv6

---

## Step 3: Install Docker on all 6 droplets

SSH into each droplet and run:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
```

---

## Step 4: Deploy the code to each droplet

On each droplet, clone the repo and navigate to that node's folder:

```bash
git clone https://github.com/you/terra-viva.git /opt/terra-viva
cd /opt/terra-viva/nodes/<this-node>
cp .env.example .env
nano .env
```

Fill in the `.env` for each node:

**Node 1 — New York:**
```env
REDIS_PASSWORD=a_strong_random_password
PORT=3000
DOMAIN=terra-viva.yourdomain.com
ACME_EMAIL=you@example.com
```

**Nodes 2–6 (Amsterdam, Singapore, Bangalore, Sydney, San Francisco):**
```env
COMPOSITOR_HOST=<NEW_YORK_DROPLET_IP>
REDIS_PORT=6379
REDIS_PASSWORD=a_strong_random_password   # same password as Node 1
```

---

## Step 5: Point your domain to Node 1

Create an A record pointing your domain to the New York droplet IP. Wait for
DNS to propagate before starting Node 1 — Traefik will attempt to provision
the Let's Encrypt certificate on startup.

```bash
# Verify DNS has propagated before proceeding
dig your-domain.com
```

---

## Step 6: Start the containers

**Node 1 — New York first** (Redis needs to be up before other nodes connect):

```bash
ssh root@<new-york-ip>
cd /opt/terra-viva/nodes/new-york
docker compose up -d --build
docker compose ps    # verify all 4 containers are running
```

**Then Nodes 2–6 in any order:**

```bash
# Amsterdam
ssh root@<amsterdam-ip>
cd /opt/terra-viva/nodes/amsterdam && docker compose up -d --build

# Singapore
ssh root@<singapore-ip>
cd /opt/terra-viva/nodes/singapore && docker compose up -d --build

# Bangalore
ssh root@<saopaulo-ip>
cd /opt/terra-viva/nodes/bangalore && docker compose up -d --build

# Sydney
ssh root@<sydney-ip>
cd /opt/terra-viva/nodes/sydney && docker compose up -d --build

# San Francisco
ssh root@<sanfrancisco-ip>
cd /opt/terra-viva/nodes/san-francisco && docker compose up -d --build
```

Docker's `restart: unless-stopped` policy handles auto-restart on reboot.

---

## Verify everything is working

```bash
# On Node 1 — check all 4 containers are running
docker compose ps

# Tail logs
docker compose logs -f compositor
docker compose logs -f terrain

# Check Redis is receiving heartbeats from other nodes
docker exec -it terra-redis redis-cli -a your_redis_password SUBSCRIBE terra:heartbeat

# Check health endpoint
curl http://localhost:3000/health

# On any other node
docker compose ps
docker compose logs -f
```

Your site should be live at `https://your-domain.com`.

---

## Adding future data sources

The pattern for any new data feed:
1. Create `nodes/<city>/index.js`
2. Add a new channel to `shared/config.js`
3. Subscribe in `compositor/index.js`
4. Render the layer in `public/index.html`
5. Push to git, pull on the relevant droplet, `docker compose up -d --build`

---

## Running additional containers on any node

Each droplet has Docker running with plenty of headroom. To add a container
to any node, add it as a service in that node's `docker-compose.yml` and run:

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
