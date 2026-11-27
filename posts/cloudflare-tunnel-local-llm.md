---
{
  "title": "How a Cloudflare Tunnel connects nishad.ai to a laptop LLM",
  "date": "2026-11-27",
  "description": "A request from a static site reaches a model on my laptop over a connection the laptop opened. Here's how that works, and why a healthy model once looked offline.",
  "tags": ["networking", "Cloudflare", "local inference"],
  "draft": false
}
---

When the [nishad.ai Terminal](/#shell) told me the model was unavailable, I checked it on the laptop. It was healthy. So was the Python gateway in front of it. What had failed was the one part neither local check exercised: the route from a visitor's browser to that gateway.

## Who calls whom?

A tunnel carries traffic for one connection inside another. In this setup, `cloudflared` on my Windows laptop **dials out** to Cloudflare's edge and establishes an encrypted HTTP/2 connection. Later, when a visitor asks a question, Cloudflare sends the HTTP request **back toward the laptop** over that open connection. The laptop initiates the connection; the visitor initiates the request. That's why I don't need to forward a port on my router.

```text
Browser → Cloudflare Worker → Cloudflare edge
                                  ↓ over the tunnel
                             cloudflared on laptop
                                  ↓ over loopback
                             Python gateway → llama.cpp
```

GitHub Pages serves the Terminal interface. The Worker forwards the prompt; Qwen3.5-9B generates the answer on the laptop's CPU. “Local” describes where inference runs, not where the prompt travels. The gateway checks a bearer token supplied by the Worker, and the model server listens only on loopback.

## A running connector isn't a working tunnel

For this proof of concept I used a Cloudflare **Quick Tunnel**. Provisioning gives `cloudflared` a random hostname, a tunnel UUID, and a secret. The Worker uses the hostname to reach the service. The connector uses the UUID and secret to register with Cloudflare. Those credentials are separate from the gateway's bearer token.

In the outage, Cloudflare rejected the connector's registration with `Unauthorized: Tunnel not found`. I don't know why the registration became invalid. I do know why recovery missed it: `cloudflared` kept retrying, and the supervisor was waiting for the process to exit.

The watchdog now calls the gateway's authenticated health endpoint **through the tunnel**. Three consecutive failures trigger recovery: create a fresh tunnel and point the Worker at its new hostname. The browser keeps using the same Worker URL.

For a permanent deployment I'd use a named tunnel with a stable hostname. [Cloudflare documents](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/#limitations) that Quick Tunnels have no uptime guarantee and don't support Server-Sent Events, the protocol the Terminal uses to stream answers.
