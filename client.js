/**
 * dsh-plan-quota — browser half.
 *
 * Contributes one pill to the composer dock, sitting next to the session
 * stats pills. The pill shows a ring with the remaining share of the
 * provider's plan window; hovering it reveals the plan name and the time
 * left before the window resets.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plan-quota',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** The Host route this half polls. */
    const ROUTE_PATH = '/dsh-plan-quota/quota.json'
    /** How often the provider answer is refreshed. */
    const REFRESH_MS = 60_000
    /** How often the countdown is re-rendered. */
    const TICK_MS = 30_000

    /** Ring geometry: 14px viewBox, 2px stroke — same as the context meter. */
    const RADIUS = 5.5
    const CIRCUMFERENCE = 2 * Math.PI * RADIUS

    /**
     * Styles live in the component so that unmounting removes them again.
     *
     * The pill copies the host's own stats-pill and context-meter styles; the
     * bubble copies the host's tooltip bubble. Every colour is a theme token,
     * so light and dark mode both follow.
     */
    const STYLE = `
      .pq-root {
        display: inline-flex;
        align-items: center;
        min-width: 0;
      }
      .pq-anchor {
        display: inline-flex;
        min-width: 0;
        font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
        /* The bubble's CSS anchor name; the bubble reads it back. */
        anchor-name: --dsh-plan-quota-pill;
      }
      .pq-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        box-sizing: border-box;
        max-width: 100%;
        padding: 1px 8px;
        border: none;
        border-radius: var(--dsw-radius-sm);
        background: transparent;
        color: var(--dsw-alias-label-tertiary);
        font: inherit;
        font-variant-numeric: tabular-nums;
        line-height: inherit;
        white-space: nowrap;
      }
      .pq-pill svg { width: 14px; height: 14px; flex: none; }
      .pq-track { fill: none; stroke: var(--dsw-alias-border-l3); stroke-width: 2; }
      .pq-fill { fill: none; stroke-width: 2; stroke-linecap: round; }
      .pq-fill-ok { stroke: var(--dsw-alias-state-success-primary); }
      .pq-fill-warn { stroke: var(--dsw-alias-state-warn-primary); }
      .pq-fill-error { stroke: var(--dsw-alias-state-error-primary); }
      .pq-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .pq-remaining { margin-left: 6px; }
      .pq-bubble {
        display: inline-flex;
        align-items: safe center;
        gap: 8px;
        position: fixed;
        z-index: 1100;
        width: max-content;
        box-sizing: border-box;
        max-width: min(50vw, calc(100vw - 24px));
        max-height: calc(100vh - 24px);
        overflow: auto;
        padding: 3px 7px;
        border-radius: var(--dsw-radius-sm);
        background: var(--dsw-alias-tooltip-bg);
        color: var(--dsw-alias-tooltip-label);
        font-size: 13px;
        line-height: 20px;
        white-space: pre-line;
        overflow-wrap: break-word;
        pointer-events: none;
        animation: pq-tooltip-in 0.15s var(--ds-ease-in-out);
        /* CSS anchor positioning: the bubble follows the anchor without any
           JavaScript measurement, and the browser keeps it on screen. */
        position-anchor: --dsh-plan-quota-pill;
        position-area: none;
        top: calc(anchor(top) - 8px);
        bottom: auto;
        left: anchor(left);
        right: auto;
        margin: 0;
        justify-self: start;
        align-self: end;
        translate: -50% -100%;
        position-try-fallbacks: --dsh-plan-quota-below, --dsh-plan-quota-right;
      }
      @position-try --dsh-plan-quota-below {
        top: calc(anchor(bottom) + 8px);
        bottom: auto;
        left: anchor(left);
        right: auto;
        align-self: start;
        translate: -50% 0;
      }
      @position-try --dsh-plan-quota-right {
        top: anchor(top);
        bottom: auto;
        left: calc(anchor(right) + 8px);
        right: auto;
        align-self: center;
        translate: 0 -50%;
      }
      @keyframes pq-tooltip-in { 0% { opacity: 0; } }
      @media (prefers-reduced-motion: reduce) {
        .pq-bubble { animation: none; }
      }
    `

    /**
     * Pick the colour band for a remaining share.
     * @param {number} pct - the remaining share, 0-100.
     * @returns {string} the modifier class name.
     */
    function band(pct) {
      if (pct < 10) return 'pq-fill-error'
      if (pct < 30) return 'pq-fill-warn'
      return 'pq-fill-ok'
    }

    /**
     * Format a remaining duration as a compact "Nh Mm" phrase.
     *
     * The provider reports the time left in its own window, so the phrase
     * stays correct regardless of the viewer's clock.
     * @param {number} ms - milliseconds left.
     * @param {Function} t - the locale translator.
     * @returns {string|null} the phrase, or null when the duration is unknown.
     */
    function formatRemaining(ms, t) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null
      const totalMinutes = Math.floor(ms / 60_000)
      const hours = Math.floor(totalMinutes / 60)
      const minutes = totalMinutes % 60
      if (hours > 0) return t('quota.hoursMinutes', { hours, minutes })
      return t('quota.minutes', { minutes })
    }

    /**
     * The composer dock pill.
     *
     * The renderer hands this component the `t` translator synthesized from
     * the entry's `locale` namespace, so the component never binds one
     * itself.
     * @param {object} props - component props.
     * @returns {object} the rendered element.
     */
    function PlanQuotaPill({ t }) {
      const [payload, setPayload] = useState(null)
      const [now, setNow] = useState(() => Date.now())
      const [hovered, setHovered] = useState(false)
      const alive = useRef(true)

      const load = useCallback(async () => {
        try {
          const response = await fetch(ROUTE_PATH, { cache: 'no-store' })
          const data = await response.json()
          if (alive.current) setPayload(data)
        } catch {
          // A failed refresh keeps the last good reading on screen.
        }
      }, [])

      useEffect(() => {
        alive.current = true
        void load()
        const refresh = setInterval(() => { void load() }, REFRESH_MS)

        // The countdown is derived locally, so it advances without asking the
        // provider again; the poll only refreshes the provider's numbers.
        const tick = setInterval(() => { setNow(Date.now()) }, TICK_MS)

        // A hidden tab does not need fresh numbers; refresh on return instead.
        const onVisibility = () => {
          if (document.visibilityState === 'visible') {
            setNow(Date.now())
            void load()
          }
        }
        document.addEventListener('visibilitychange', onVisibility)

        return () => {
          alive.current = false
          clearInterval(refresh)
          clearInterval(tick)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [load])

      const window0 = payload && payload.ok && Array.isArray(payload.windows) ? payload.windows[0] : undefined
      const pct = window0 ? Number(window0.remainingPct) : NaN
      const usable = Number.isFinite(pct)

      // The provider's own remaining time is preferred over a locally derived
      // one, because it does not depend on this machine's clock.
      const remaining = window0
        ? formatRemaining(
            typeof window0.remainsMs === 'number' && window0.remainsMs > 0
              ? window0.remainsMs
              : typeof window0.resetAt === 'number'
                ? window0.resetAt - now
                : null,
            t,
          )
        : null

      const percent = usable ? `${Math.round(pct)}%` : null
      const planLabel = payload && payload.ok && payload.planLabel ? payload.planLabel : null

      // Every hook runs before any early return, so the hook order stays the
      // same across renders.
      const bubbleText = useMemo(() => {
        if (planLabel === null) return null
        return t('quota.headline', { plan: planLabel })
      }, [planLabel, t])

      if (!usable || percent === null) return null

      return h(
        'span',
        { className: 'pq-root' },
        h('style', null, STYLE),
        h(
          'span',
          {
            className: 'pq-anchor',
            onPointerEnter: (event) => { if (event.pointerType !== 'touch') setHovered(true) },
            onPointerLeave: () => setHovered(false),
          },
          h('span', { className: 'pq-pill' },
            h('svg', { viewBox: '0 0 14 14', width: 14, height: 14, 'aria-hidden': true },
              h('circle', { className: 'pq-track', cx: 7, cy: 7, r: RADIUS }),
              h('circle', {
                className: `pq-fill ${band(pct)}`,
                cx: 7,
                cy: 7,
                r: RADIUS,
                strokeDasharray: `${CIRCUMFERENCE * Math.max(0, Math.min(100, pct)) / 100} ${CIRCUMFERENCE}`,
                transform: 'rotate(-90 7 7)',
              }),
            ),
            h('span', { className: 'pq-label' }, percent),
            remaining !== null
              ? h('span', { className: 'pq-label pq-remaining' }, remaining)
              : null,
          ),
        ),
        hovered && bubbleText !== null
          ? h(
            'span',
            {
              className: 'pq-bubble',
              role: 'tooltip',
            },
            h('span', null, bubbleText),
          )
          : null,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        // The built-in locale ids are `zh` and `en`; a dictionary keyed by any
        // other tag is registered but never consulted, so the active language
        // silently falls back to English.
        ctx.effect(() => ctx.locale.register('plan-quota', {
          zh: {
            'quota.headline': '{plan}可用额度',
            'quota.hoursMinutes': '{hours} 小时 {minutes} 分钟后重置',
            'quota.minutes': '{minutes} 分钟后重置',
          },
          en: {
            'quota.headline': '{plan} quota',
            'quota.hoursMinutes': 'resets in {hours}h {minutes}m',
            'quota.minutes': 'resets in {minutes}m',
          },
        }), 'plan-quota: dictionaries')

        // One dock entry per indicator, so the slot's `list` cardinality keeps
        // this pill alongside the host's own statistics pills.
        ctx.slots.inject('conversation.composer.dock', function* () {
          yield ctx.slots.register({
            name: 'conversation.composer.dock',
            id: 'plan-quota',
            order: 2,
            locale: 'plan-quota',
          }, PlanQuotaPill)
        })
      },
    }
  },
})
