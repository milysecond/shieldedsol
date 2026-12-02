# @shieldedsol/sdk

> Not published to npm yet. Use this package from the repo, or call the public REST API at https://www.shieldedsol.com/api/v1/protocols.

TypeScript client for the [Shielded Sol](https://www.shieldedsol.com) public API.

## Install

```bash
npm install ./packages/sdk   # from the repo root; not on the npm registry
```

## Usage

```ts
import { createClient } from '@shieldedsol/sdk';

const client = createClient(); // https://www.shieldedsol.com

const live = await client.listProtocols();
console.log(live.totalTvlUsd, live.protocols.map((p) => p.name));

const mb = await client.getProtocol('magicblock');
console.log(mb.protocol.tvlUsd, mb.protocol.pools);

// Helius Privacy Rings: public deposit/withdraw volumes + tx counts
const rings = await client.getProtocol('helius-rings');
const f = rings.protocol.flows; // null for protocols without flow data
if (f?.status === 'complete') {
  console.log(f.depositVolumeUsd, f.withdrawVolumeUsd, f.txCount);
}

const hist = await client.tvlHistory('30d');
console.log(hist.dataPoints, hist.source);
```

## API surface

| Method | Endpoint |
|--------|----------|
| `health()` | `GET /api/v1/health` |
| `listProtocols()` | `GET /api/v1/protocols` |
| `getProtocol(id)` | `GET /api/v1/protocols/{id}` |
| `tvlHistory(range)` | `GET /api/v1/history/tvl` |
| `protocolHistory(name, range)` | `GET /api/v1/history/protocol` |

OpenAPI: https://www.shieldedsol.com/api/v1/openapi.json

## Options

```ts
createClient({
  baseUrl: 'https://www.shieldedsol.com',
  headers: { 'User-Agent': 'my-app' },
});
```
