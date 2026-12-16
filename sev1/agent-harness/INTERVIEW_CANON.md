# Big Tech SWE & ML Interview Concept Canon

Every creative studio draws from **popular, high-demand, real-world Software Engineering & Machine Learning System Design concepts** frequently asked at Google, Meta, Amazon, Netflix, Uber, Stripe, TikTok/ByteDance, Microsoft, and OpenAI — never obscure graduate-school math or niche academic abstractions.

## Core SWE System Design Blockbusters
1. **Rate Limiter & API Gateway (Stripe / Cloudflare / Amazon):** Token Bucket vs. Sliding Window, burst absorption, noisy-neighbor isolation, graceful shedding.
2. **News Feed Fan-Out & Celebrity Hot-Keys (Meta / X / Instagram):** Fan-out on Write (push) vs. Fan-out on Read (pull) and the Hybrid Celebrity switch when a mega-star breaks naive queues.
3. **Flash-Sale & Ticketmaster Double-Booking Prevention (Ticketmaster / Amazon / Stripe):** Virtual waiting rooms, temporary seat holds (TTL locks), optimistic vs. pessimistic locking, and idempotent payment retries.
4. **Nearby Drivers & Spatial Dispatch (Uber / DoorDash / Lyft):** Geohash / Quadtree dynamic cell splitting, matching moving supply & demand surges, eta vs. batch matching.
5. **Real-Time Chat, Presence & Ordering (WhatsApp / Slack / Discord):** Persistent WebSockets, offline delivery queues, heartbeat presence storms, read receipts & fan-out groups.
6. **URL Shortener, Caching & Global CDN (Bitly / Google / Cloudflare):** Read-heavy edge caching, LRU eviction, cache invalidation / stampedes, sharding hot keys.
7. **Search Autocomplete / Typeahead (Google / Amazon):** Prefix tries, top-K hot caching, typo tolerance, real-time trending spikes.

## Core ML & Modern AI System Design Blockbusters
8. **Two-Stage Recommendation Feed (YouTube / TikTok / Netflix / Instagram):** Retrieval (candidate generation) → Ranking → Re-ranking (diversity, freshness, filter-bubble avoidance, cold start).
9. **LLM Inference Serving & RAG Pipeline (OpenAI / Anthropic / Google / Microsoft):** Context-window packing, chunk retrieval + reranking vs. hallucination, KV-cache prefix reuse, continuous batching (latency vs. throughput).
10. **Real-Time Fraud Detection & Ads CTR Pipeline (Stripe / Meta / Google Ads):** Precision vs. Recall threshold trade-offs under asymmetric dollar costs, class imbalance, feature drift, real-time vs. batch signals.
11. **A/B Testing, Experimentation & Bandits (Netflix / Airbnb / Booking / Meta):** Traffic splitting, novelty effects, peeking traps, Explore vs. Exploit rollouts.
12. **Training Dynamics: Overfitting, Data Quality & Feedback Loops (Big Tech Applied ML):** Memorizing noisy training data vs. generalizing to unseen shifts, data leakage, model decay in production.

## Golden Design Rule
Never build a whiteboard quiz or box-and-arrows diagram editor. Turn one of these iconic systems into an **immediately playable, tactile, visually unforgettable world** where any curious 18–40 adult gets an instant early win in 20–40 seconds and *feels* why Big Tech engineers design systems this way.
