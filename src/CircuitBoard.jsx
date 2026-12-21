import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './CircuitBoard.css';

const WIRE_META = {
    L: { label: 'Live (L)', short: 'L', color: '#ef4444', word: 'red' },
    N: { label: 'Neutral (N)', short: 'N', color: '#3b82f6', word: 'blue' },
    PE: { label: 'Earth (PE)', short: 'PE', color: '#22c55e', word: 'green' },
};

const TERMINALS = {
    'supply-L': { id: 'supply-L', label: 'L', type: 'L', title: 'Supply L' },
    'supply-N': { id: 'supply-N', label: 'N', type: 'N', title: 'Supply N' },
    'supply-PE': { id: 'supply-PE', label: 'PE', type: 'PE', title: 'Supply PE' },
    'breaker-in': { id: 'breaker-in', label: 'in', type: 'L', title: 'Breaker "in"' },
    'breaker-out': { id: 'breaker-out', label: 'out', type: 'L', title: 'Breaker "out"' },
    'nbar-1': { id: 'nbar-1', label: '1', type: 'N', title: 'Neutral Bar 1' },
    'nbar-2': { id: 'nbar-2', label: '2', type: 'N', title: 'Neutral Bar 2' },
    'nbar-3': { id: 'nbar-3', label: '3', type: 'N', title: 'Neutral Bar 3' },
    'lamp-L': { id: 'lamp-L', label: 'L', type: 'L', title: 'Lamp L' },
    'lamp-N': { id: 'lamp-N', label: 'N', type: 'N', title: 'Lamp N' },
};

const NEUTRAL_SLOTS = ['nbar-1', 'nbar-2', 'nbar-3'];

function addEdge(graph, a, b) {
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a).add(b);
    graph.get(b).add(a);
}

function buildGraph(wires, isBreakerClosed) {
    const graph = new Map();
    // Neutral Bar slots 1, 2, 3 are internally linked like a real busbar
    addEdge(graph, 'nbar-1', 'nbar-2');
    addEdge(graph, 'nbar-2', 'nbar-3');

    if (isBreakerClosed) {
        addEdge(graph, 'breaker-in', 'breaker-out');
    }

    for (const w of wires) {
        addEdge(graph, w.from, w.to);
    }
    return graph;
}

function getReachable(graph, start) {
    const visited = new Set([start]);
    const queue = [start];
    while (queue.length > 0) {
        const curr = queue.shift();
        const nextNodes = graph.get(curr);
        if (!nextNodes) continue;
        for (const next of nextNodes) {
            if (!visited.has(next)) {
                visited.add(next);
                queue.push(next);
            }
        }
    }
    return visited;
}

function analyzeCircuit(wires, isBreakerClosed) {
    const graph = buildGraph(wires, isBreakerClosed);
    const openGraph = buildGraph(wires, false);
    const closedGraph = buildGraph(wires, true);

    const liveReach = getReachable(graph, 'supply-L');
    const neutralReach = getReachable(graph, 'supply-N');

    const liveToNeutralShort = liveReach.has('supply-N');
    const liveToEarthShort = liveReach.has('supply-PE');
    const hasShort = liveToNeutralShort || liveToEarthShort;

    const liveReachesLamp = liveReach.has('lamp-L');
    const neutralReachesLamp = neutralReach.has('lamp-N');

    const bypassesBreaker = getReachable(openGraph, 'supply-L').has('lamp-L');

    const directNeutralBypass = wires.some(
        (w) =>
            (w.from === 'supply-N' && w.to === 'lamp-N') ||
            (w.from === 'lamp-N' && w.to === 'supply-N')
    );
    const openNeutralReach = getReachable(openGraph, 'supply-N');
    const usesNeutralBar =
        !directNeutralBypass &&
        NEUTRAL_SLOTS.some((slot) => openNeutralReach.has(slot)) &&
        openNeutralReach.has('lamp-N');

    const colorsOk = wires.every((w) => {
        const t1 = TERMINALS[w.from].type;
        const t2 = TERMINALS[w.to].type;
        return t1 === t2 && w.color === t1;
    });

    // Check whether current wiring would succeed once both switches are turned ON
    const closedLive = getReachable(closedGraph, 'supply-L');
    const closedNeutral = getReachable(closedGraph, 'supply-N');
    const closedShort = closedLive.has('supply-N') || closedLive.has('supply-PE');
    const wiresReady =
        !closedShort &&
        closedLive.has('lamp-L') &&
        closedNeutral.has('lamp-N') &&
        !bypassesBreaker &&
        usesNeutralBar &&
        colorsOk;

    return {
        liveToNeutralShort,
        liveToEarthShort,
        hasShort,
        liveReachesLamp,
        neutralReachesLamp,
        bypassesBreaker,
        usesNeutralBar,
        directNeutralBypass,
        colorsOk,
        wiresReady,
        liveReach,
        neutralReach,
    };
}

function getNextHint(wires, mainPowerOn, breakerOn) {
    const analysis = analyzeCircuit(wires, breakerOn);
    const openGraph = buildGraph(wires, false);
    const openLive = getReachable(openGraph, 'supply-L');
    const openNeutral = getReachable(openGraph, 'supply-N');

    if (mainPowerOn && !analysis.wiresReady) {
        return {
            action: 'power-off',
            text: 'Safety tip: Turn Main Power OFF first before editing wires.',
        };
    }
    if (analysis.hasShort) {
        return {
            action: 'none',
            text: 'Shortcut detected! Tap the wire connecting two different colors to remove it.',
        };
    }
    if (analysis.bypassesBreaker) {
        return {
            action: 'none',
            text: 'Tap the wire going straight to Lamp L, then route red through Breaker "in" and "out".',
        };
    }
    if (analysis.directNeutralBypass) {
        return {
            action: 'none',
            text: 'Tap the wire jumping straight from Supply N to Lamp N, then use two blue Neutral Bar slots.',
        };
    }
    if (!openLive.has('breaker-in') && !openLive.has('breaker-out')) {
        return {
            from: 'supply-L',
            to: 'breaker-in',
            color: 'L',
            text: 'Hint: Pick Red (L), then connect Supply L to Breaker "in".',
        };
    }
    if (!getReachable(openGraph, 'lamp-L').has('breaker-in') &&
        !getReachable(openGraph, 'lamp-L').has('breaker-out')) {
        const outSlot = openLive.has('breaker-in') ? 'breaker-out' : 'breaker-in';
        return {
            from: outSlot,
            to: 'lamp-L',
            color: 'L',
            text: `Hint: Pick Red (L), then connect ${TERMINALS[outSlot].title} to Lamp L.`,
        };
    }
    if (!NEUTRAL_SLOTS.some((slot) => openNeutral.has(slot))) {
        return {
            from: 'supply-N',
            to: 'nbar-1',
            color: 'N',
            text: 'Hint: Pick Blue (N), then connect Supply N to slot 1 on Neutral Bar N.',
        };
    }
    if (!openNeutral.has('lamp-N')) {
        const usedSlots = new Set(
            wires.flatMap((w) => [w.from, w.to]).filter((id) => NEUTRAL_SLOTS.includes(id))
        );
        const targetSlot = NEUTRAL_SLOTS.find((s) => !usedSlots.has(s)) || 'nbar-2';
        return {
            from: targetSlot,
            to: 'lamp-N',
            color: 'N',
            text: `Hint: Pick Blue (N), then connect ${TERMINALS[targetSlot].title} to Lamp N.`,
        };
    }
    if (!analysis.colorsOk) {
        return {
            action: 'none',
            text: 'Almost! Tap any mismatched wire to remove it: use Red for L/in/out and Blue for N/1/2/3.',
        };
    }
    if (!breakerOn) {
        return {
            action: 'breaker-on',
            text: 'Wiring looks great! Now flip Breaker C10 to I ON.',
        };
    }
    if (!mainPowerOn) {
        return {
            action: 'power-on',
            text: 'Now flip Main Power ON to light up the room!',
        };
    }
    return {
        action: 'none',
        text: 'All set! Enjoy the glowing lamp!',
    };
}

function buildWirePath(p1, p2, fromId, toId, color) {
    const involvesLamp = fromId.startsWith('lamp-') || toId.startsWith('lamp-');
    if (involvesLamp) {
        // Route smoothly upward in the open lane between the bottom row and ceiling lamp
        const [lampPt, lowPt] = fromId.startsWith('lamp-') ? [p1, p2] : [p2, p1];
        const pull = Math.max(46, Math.abs(lampPt.y - lowPt.y) * 0.55);
        return `M ${lowPt.x} ${lowPt.y} C ${lowPt.x} ${lowPt.y - pull}, ${lampPt.x} ${lampPt.y + pull}, ${lampPt.x} ${lampPt.y}`;
    }

    // Bottom-row horizontal jumps dip neatly down into the dark wiring trench
    const dx = Math.abs(p1.x - p2.x);
    const crossesCenter =
        (fromId.startsWith('supply-') && toId.startsWith('nbar-')) ||
        (toId.startsWith('supply-') && fromId.startsWith('nbar-'));

    let dip = Math.min(72, Math.max(44, dx * 0.25));
    if (crossesCenter) {
        dip = color === 'PE' ? 116 : color === 'N' ? 96 : 80;
    }
    return `M ${p1.x} ${p1.y} C ${p1.x} ${p1.y + dip}, ${p2.x} ${p2.y + dip}, ${p2.x} ${p2.y}`;
}

export default function CircuitBoard({ onLevelComplete }) {
    const boardRef = useRef(null);
    const dotRefs = useRef({});
    const solvedRef = useRef(false);

    const [tool, setTool] = useState('L');
    const [wires, setWires] = useState([]);
    const [selected, setSelected] = useState(null);
    const [mainPowerOn, setMainPowerOn] = useState(false);
    const [breakerOn, setBreakerOn] = useState(false);
    const [positions, setPositions] = useState({});
    const [mousePos, setMousePos] = useState(null);
    const [hint, setHint] = useState(null);
    const [tripped, setTripped] = useState(false);
    const [safetyFlash, setSafetyFlash] = useState(false);
    const [solved, setSolved] = useState(false);
    const [feedback, setFeedback] = useState({
        tone: 'info',
        text: 'Pick a wire color, then tap Dot 1 → Dot 2 to connect. Tap any wire to remove it!',
    });

    const measurePositions = useCallback(() => {
        const board = boardRef.current;
        if (!board) return;
        const bRect = board.getBoundingClientRect();
        const next = {};
        for (const id of Object.keys(TERMINALS)) {
            const el = dotRefs.current[id];
            if (!el) continue;
            const r = el.getBoundingClientRect();
            next[id] = {
                x: r.left + r.width / 2 - bRect.left,
                y: r.top + r.height / 2 - bRect.top,
            };
        }
        setPositions(next);
    }, []);

    useLayoutEffect(() => {
        measurePositions();
        const fontFallback = window.setTimeout(measurePositions, 120);
        window.addEventListener('resize', measurePositions);
        let ro;
        if (typeof ResizeObserver !== 'undefined' && boardRef.current) {
            ro = new ResizeObserver(measurePositions);
            ro.observe(boardRef.current);
        }
        return () => {
            window.clearTimeout(fontFallback);
            window.removeEventListener('resize', measurePositions);
            if (ro) ro.disconnect();
        };
    }, [measurePositions]);

    const analysis = useMemo(
        () => analyzeCircuit(wires, breakerOn),
        [wires, breakerOn]
    );

    const lampLit =
        mainPowerOn &&
        !analysis.hasShort &&
        analysis.liveReachesLamp &&
        analysis.neutralReachesLamp;

    const setDotRef = useCallback(
        (id) => (el) => {
            if (el) dotRefs.current[id] = el;
        },
        []
    );

    const triggerSafetyWarning = useCallback((text) => {
        setSafetyFlash(true);
        setFeedback({ tone: 'warn', text });
        window.setTimeout(() => setSafetyFlash(false), 700);
    }, []);

    const evaluateSwitches = useCallback(
        (nextMain, nextBreaker, currentWires) => {
            const check = analyzeCircuit(currentWires, nextBreaker);

            if (nextMain && check.hasShort) {
                setMainPowerOn(true);
                setBreakerOn(false);
                setTripped(true);
                setSolved(false);
                window.setTimeout(() => setTripped(false), 900);
                setFeedback({
                    tone: 'error',
                    text: check.liveToEarthShort
                        ? 'ZAP! Breaker tripped! Red (L) touched Green (PE) earth directly.'
                        : 'ZAP! Breaker tripped! Red (L) touched Blue (N) directly instead of going through the lamp.',
                });
                return;
            }

            setMainPowerOn(nextMain);
            setBreakerOn(nextBreaker);

            if (!nextMain) {
                setSolved(false);
                setFeedback({
                    tone: 'info',
                    text: check.wiresReady
                        ? 'Power is OFF. Flip Breaker C10 ON, then Main Power ON to test!'
                        : 'Power is OFF—safe to tap dots and add or remove wires.',
                });
                return;
            }

            if (check.liveReachesLamp && check.neutralReachesLamp) {
                if (check.bypassesBreaker) {
                    setFeedback({
                        tone: 'warn',
                        text: 'Lamp lit, but Breaker C10 was skipped! Turn power OFF and route red through "in" and "out".',
                    });
                } else if (!check.usesNeutralBar) {
                    setFeedback({
                        tone: 'warn',
                        text: 'Lamp lit! Last step: route the blue Neutral wire through any two slots on Neutral Bar N.',
                    });
                } else if (!check.colorsOk) {
                    setFeedback({
                        tone: 'warn',
                        text: 'It works! One polish: swap mismatched wires so Live uses red and Neutral uses blue.',
                    });
                } else {
                    setSolved(true);
                    setHint(null);
                    setFeedback({
                        tone: 'success',
                        text: 'You did it! Power flows safely through Breaker C10, lights the lamp, and returns via Neutral Bar N.',
                    });
                    if (!solvedRef.current) {
                        solvedRef.current = true;
                        onLevelComplete?.();
                    }
                }
                return;
            }

            if (!nextBreaker) {
                setFeedback({
                    tone: 'info',
                    text: 'Main Power is ON, and Breaker C10 is OFF. Flip Breaker C10 to I ON to send power through!',
                });
            } else {
                setFeedback({
                    tone: 'warn',
                    text: 'No light yet! Electricity needs a full loop: Red from Supply → Breaker → Lamp L, and Blue from Lamp N → Neutral Bar → Supply N.',
                });
            }
        },
        [onLevelComplete]
    );

    const handleToggleMain = () => {
        setSelected(null);
        setHint(null);
        evaluateSwitches(!mainPowerOn, breakerOn, wires);
    };

    const handleToggleBreaker = () => {
        setSelected(null);
        setHint(null);
        evaluateSwitches(mainPowerOn, !breakerOn, wires);
    };

    const handleTerminalClick = (id) => {
        if (mainPowerOn) {
            triggerSafetyWarning('Safety first! Turn Main Power OFF before touching wires.');
            return;
        }

        if (!selected) {
            setSelected(id);
            const t = TERMINALS[id];
            if (t.type !== tool) {
                setFeedback({
                    tone: 'warn',
                    text: `Selected ${t.title} with a ${WIRE_META[tool].word} wire (usually ${WIRE_META[t.type].word}). Tap another dot or switch color!`,
                });
            } else {
                setFeedback({
                    tone: 'info',
                    text: `Selected ${t.title} — now tap a second dot to connect the ${WIRE_META[tool].word} wire.`,
                });
            }
            return;
        }

        if (selected === id) {
            setSelected(null);
            setFeedback({ tone: 'info', text: 'Selection canceled. Tap any dot to start a wire.' });
            return;
        }

        const exists = wires.some(
            (w) =>
                (w.from === selected && w.to === id) || (w.from === id && w.to === selected)
        );
        if (exists) {
            setSelected(null);
            setFeedback({
                tone: 'info',
                text: 'Those two dots are already connected. Tap the wire itself if you want to remove it.',
            });
            return;
        }

        const nextWires = [
            ...wires,
            { id: `${selected}-${id}-${Date.now()}`, from: selected, to: id, color: tool },
        ];
        const tA = TERMINALS[selected];
        const tB = TERMINALS[id];
        const nextCheck = analyzeCircuit(nextWires, true);

        setWires(nextWires);
        setSelected(null);
        setHint(null);

        if (nextCheck.hasShort) {
            setFeedback({
                tone: 'warn',
                text: 'Heads up—that makes a shortcut between different wire lines! Turn Breaker ON to test it, or tap that wire to remove it.',
            });
        } else if (tA.type !== tB.type) {
            setFeedback({
                tone: 'warn',
                text: `${tA.title} and ${tB.title} are different types. You can test it or tap the wire to remove it.`,
            });
        } else if (tool !== tA.type) {
            setFeedback({
                tone: 'warn',
                text: `Connected! Tip: Electricians usually use ${WIRE_META[tA.type].word} wire here instead of ${WIRE_META[tool].word}.`,
            });
        } else if (nextCheck.wiresReady) {
            setFeedback({
                tone: 'success',
                text: 'All wires look ready! Flip Breaker C10 to I ON, then tap Main Power ON.',
            });
        } else {
            setFeedback({
                tone: 'info',
                text: `Connected ${tA.title} → ${tB.title}. Keep going or tap Hint for the next wire!`,
            });
        }
    };

    const handleRemoveWire = (wireId) => {
        if (mainPowerOn) {
            triggerSafetyWarning('Safety first! Turn Main Power OFF before removing a wire.');
            return;
        }
        setWires((prev) => prev.filter((w) => w.id !== wireId));
        setHint(null);
        setFeedback({
            tone: 'info',
            text: 'Wire removed. Pick a color and try a different path!',
        });
    };

    const handleClear = () => {
        if (mainPowerOn) {
            triggerSafetyWarning('Turn Main Power OFF before clearing wires.');
            return;
        }
        setWires([]);
        setSelected(null);
        setBreakerOn(false);
        setHint(null);
        setSolved(false);
        solvedRef.current = false;
        setFeedback({
            tone: 'info',
            text: 'Board cleared! Start fresh: pick Red (L) and connect Supply L to Breaker "in".',
        });
    };

    const handleHint = () => {
        const nextHint = getNextHint(wires, mainPowerOn, breakerOn);
        setHint(nextHint);
        if (nextHint.color) setTool(nextHint.color);
        setFeedback({ tone: 'info', text: nextHint.text });
    };

    const handlePointerMove = (e) => {
        if (!selected || e.pointerType !== 'mouse' || !boardRef.current) return;
        const rect = boardRef.current.getBoundingClientRect();
        setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    };

    const renderTerminal = (id) => {
        const t = TERMINALS[id];
        const isSelected = selected === id;
        const isHinted = hint?.from === id || hint?.to === id;
        return (
            <div className={`term-slot term-${t.type}`} key={id}>
                <button
                    type="button"
                    ref={setDotRef(id)}
                    className={`terminal-btn terminal-${t.type} ${isSelected ? 'is-selected' : ''} ${
                        isHinted ? 'is-hinted' : ''
                    }`}
                    onClick={() => handleTerminalClick(id)}
                    aria-label={t.title}
                >
                    <span className="terminal-core" />
                </button>
                <span className="term-label">{t.label}</span>
            </div>
        );
    };

    const pulseBreaker = hint?.action === 'breaker-on' || (analysis.wiresReady && !breakerOn);
    const pulsePower =
        hint?.action === 'power-on' ||
        hint?.action === 'power-off' ||
        safetyFlash ||
        (analysis.wiresReady && breakerOn && !mainPowerOn);

    return (
        <div className="circuit-wrapper">
            {/* Volty coaching banner */}
            <div className={`volty-banner tone-${feedback.tone}`}>
                <div className="volty-text">
                    <span className="volty-emoji" aria-hidden="true">🤖</span>
                    <span>
            <strong>Volty:</strong> {feedback.text}
          </span>
                </div>
                <button type="button" className="btn-hint" onClick={handleHint}>
                    💡 Hint
                </button>
            </div>

            {/* Controls toolbar */}
            <div className="circuit-toolbar">
                <button
                    type="button"
                    className={`btn-power ${mainPowerOn ? 'is-on' : ''} ${pulsePower ? 'pulse-ready' : ''}`}
                    onClick={handleToggleMain}
                >
                    <span className="power-dot" />
                    {mainPowerOn ? 'POWER ON' : 'POWER OFF'}
                </button>

                <div className="wire-picker">
                    {(['L', 'N', 'PE']).map((type) => (
                        <button
                            key={type}
                            type="button"
                            className={`btn-wire wire-${type} ${tool === type ? 'is-active' : ''}`}
                            onClick={() => setTool(type)}
                        >
                            <span className="swatch" style={{ background: WIRE_META[type].color }} />
                            {WIRE_META[type].label}
                        </button>
                    ))}
                </div>

                <button type="button" className="btn-clear" onClick={handleClear}>
                    🧹 Clear Wires
                </button>
            </div>

            {/* Main circuit canvas */}
            <div
                className={`board ${solved ? 'is-solved' : ''}`}
                ref={boardRef}
                onPointerMove={handlePointerMove}
                onPointerLeave={() => setMousePos(null)}
            >
                {/* Top Row: Ceiling Lamp */}
                <div className="board-row row-ceiling">
                    <div className={`card card-lamp ${lampLit ? 'lamp-lit' : ''}`}>
                        <div className="card-head">
                            <svg
                                className="lamp-icon"
                                viewBox="0 0 64 64"
                                width="54"
                                height="54"
                                aria-hidden="true"
                            >
                                <circle
                                    cx="32"
                                    cy="24"
                                    r="18"
                                    fill={lampLit ? '#fde047' : '#e2e8f0'}
                                    stroke={lampLit ? '#eab308' : '#94a3b8'}
                                    strokeWidth="3"
                                />
                                <path
                                    d="M25 28c0-5 14-5 14 0m-7-4v14"
                                    stroke={lampLit ? '#ca8a04' : '#64748b'}
                                    strokeWidth="2.5"
                                    fill="none"
                                    strokeLinecap="round"
                                />
                                <rect x="24" y="42" width="16" height="10" rx="3" fill="#475569" />
                                <line x1="25" y1="46" x2="39" y2="46" stroke="#94a3b8" strokeWidth="2" />
                            </svg>
                            <div className="card-title">Ceiling Lamp (100W)</div>
                            <div className="lamp-status">{lampLit ? 'LIT!' : 'Dark'}</div>
                        </div>
                        <div className="term-row">
                            {renderTerminal('lamp-L')}
                            {renderTerminal('lamp-N')}
                        </div>
                    </div>
                </div>

                {/* Bottom Row: Distribution Panel */}
                <div className="board-row row-panel">
                    <div className="card card-supply">
                        <div className="card-head">
                            <div className="card-title">⚡ Supply 230V</div>
                            <div className="card-sub">Power from wall</div>
                        </div>
                        <div className="term-row">
                            {renderTerminal('supply-L')}
                            {renderTerminal('supply-N')}
                            {renderTerminal('supply-PE')}
                        </div>
                    </div>

                    <div className="card card-breaker">
                        <div className="term-top-single">{renderTerminal('breaker-out')}</div>
                        <div className="card-title">Breaker C10</div>
                        <button
                            type="button"
                            className={`breaker-toggle ${breakerOn ? 'is-on' : 'is-off'} ${
                                tripped ? 'is-tripped' : ''
                            } ${pulseBreaker ? 'pulse-ready' : ''}`}
                            onClick={handleToggleBreaker}
                        >
                            {breakerOn ? 'I  ON' : 'O  OFF'}
                        </button>
                        <div className="term-bottom-single">{renderTerminal('breaker-in')}</div>
                    </div>

                    <div className="card card-nbar">
                        <div className="card-head">
                            <div className="card-title">Neutral Bar N</div>
                            <div className="card-sub">Slots 1, 2, 3 are linked</div>
                        </div>
                        <div className="term-row nbar-row">
                            <div className="nbar-rail" aria-hidden="true" />
                            {renderTerminal('nbar-1')}
                            {renderTerminal('nbar-2')}
                            {renderTerminal('nbar-3')}
                        </div>
                    </div>
                </div>

                {/* Wire SVG layer: above cards (z-index: 10), below dot buttons (z-index: 20) */}
                <svg className="wires-svg" aria-label="Connected wires">
                    {/* One-step dashed hint preview */}
                    {hint?.from && hint?.to && positions[hint.from] && positions[hint.to] && (
                        <path
                            className="wire-hint"
                            d={buildWirePath(
                                positions[hint.from],
                                positions[hint.to],
                                hint.from,
                                hint.to,
                                hint.color
                            )}
                            stroke={WIRE_META[hint.color].color}
                        />
                    )}

                    {/* Placed wires */}
                    {wires.map((w) => {
                        const p1 = positions[w.from];
                        const p2 = positions[w.to];
                        if (!p1 || !p2) return null;
                        const d = buildWirePath(p1, p2, w.from, w.to, w.color);
                        const flowActive =
                            lampLit &&
                            (analysis.liveReach.has(w.from) || analysis.neutralReach.has(w.from));

                        return (
                            <g key={w.id}>
                                <path className="wire-shadow" d={d} />
                                <path
                                    className={`wire-line ${flowActive ? 'is-flowing' : ''}`}
                                    d={d}
                                    stroke={WIRE_META[w.color].color}
                                />
                                {/* Wide invisible click target so kids can tap any wire to delete it */}
                                <path
                                    className="wire-hit"
                                    d={d}
                                    onClick={() => handleRemoveWire(w.id)}
                                >
                                    <title>Click to remove this wire</title>
                                </path>
                            </g>
                        );
                    })}

                    {/* Rubber-band preview line (mouse hover only) */}
                    {selected && mousePos && positions[selected] && (
                        <path
                            className="wire-preview"
                            d={`M ${positions[selected].x} ${positions[selected].y} Q ${
                                (positions[selected].x + mousePos.x) / 2
                            } ${Math.min(positions[selected].y, mousePos.y) - 36} ${mousePos.x} ${
                                mousePos.y
                            }`}
                            stroke={WIRE_META[tool].color}
                        />
                    )}
                </svg>
            </div>
        </div>
    );
}