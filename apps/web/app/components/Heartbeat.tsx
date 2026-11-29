export type HeartbeatState = 'flatline' | 'pulse';

// One ECG period, 200 units wide, baseline at y=30.
const PERIOD = 'L40 30 L48 30 L54 22 L60 30 L74 30 L80 36 L88 4 L96 54 L104 30 L120 30 L130 24 L142 30 L200 30';
const pulsePath = `M0 30 ${PERIOD} ${PERIOD.replace(/L(\d+) /g, (_m, x) => `L${Number(x) + 200} `)}`;

/**
 * The signature element. `flatline` is a dead trace; `pulse` scrolls an ECG trace.
 * Animation is CSS-only and disabled under prefers-reduced-motion (the trace is then static).
 */
export function Heartbeat({ state, label, className = '' }: { state: HeartbeatState; label?: string; className?: string }) {
  const text = label ?? (state === 'flatline' ? 'Flatline: no vital signs' : 'Pulse detected: vital signs present');
  return (
    <svg role="img" aria-label={text} viewBox="0 0 400 60" preserveAspectRatio="none" className={`block h-16 w-full overflow-hidden ${className}`}>
      <title>{text}</title>
      <line x1="0" x2="400" y1="30" y2="30" stroke="#24302b" strokeWidth="1" strokeDasharray="2 6" />
      {state === 'flatline' ? (
        <line x1="0" x2="400" y1="30" y2="30" stroke="#6f7a74" strokeWidth="2" className="hb-trace" vectorEffect="non-scaling-stroke" />
      ) : (
        <g className="hb-scroll">
          <path d={pulsePath} stroke="#39ff88" strokeWidth="2" className="hb-trace hb-glow hb-rise" vectorEffect="non-scaling-stroke" />
        </g>
      )}
    </svg>
  );
}
