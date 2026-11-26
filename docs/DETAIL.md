# Plan quota

Displays the remaining quota of your AI subscription plan in the composer dock,
next to the session statistics (`tok/s`, cache hit, context occupancy).

## What it shows

A ring with the remaining share of the plan's current window, drawn next to the
session statistics in the composer dock, followed by the time left before the
window resets:

```
◔ 63% 1小时10分钟后重置
```

The ring's colour follows the remaining share — green while there is room,
amber when it runs low, red when it is nearly spent. Hovering the ring opens a
tooltip that names the plan:

> TokenPlanMax可用额度

## Supported plans

| Plan | Region | Status |
| --- | --- | --- |
| MiniMax M Plan (TokenPlanMax) | China | Supported |
| MiniMax M Plan | International | Endpoint available; needs an international key |

## Using it

The plugin reads the API key from the Harness credential service under the name
`MINIMAX_CN_API_KEY` — the same credential the `minimax-cn` provider already
uses, so there is nothing extra to configure. Store it on the Models page, or
add the provider yourself:

```yaml
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      minimax-cn:
        apiKeyEnv: MINIMAX_CN_API_KEY
```

The key is read in memory on each refresh and is never written to disk.

## Refresh and cost

The provider is asked once a minute, and the answer is cached on the Host for
the same minute, so several open tabs still cost one request. The countdown
advances locally between refreshes.

Checking the quota does not call a model and does not consume plan quota. It
also does not appear in the Harness token statistics, which count model
requests only.

## Limitations

- Only accounts with an active subscription plan report a quota. An account
  on pay-as-you-go billing has no plan window, and the indicator stays hidden
  rather than showing an empty reading.
- The remaining time comes from the provider, so it reflects the provider's
  window rather than a locally computed one.
- The indicator appears next to the composer, which means it appears once a
  session is open.
