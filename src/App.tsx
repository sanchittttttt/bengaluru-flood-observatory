import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, CloudRain, LocateFixed, Minus, Plus, Radio, RotateCcw, Waves, Wifi, WifiOff, X } from "lucide-react";
import { CityScene } from "./components/CityScene";
import "./App.css";

const ROUTE_A_FAILURE_FLOOD_LEVEL = 0.6;

export default function App() {
  const controls = useRef<OrbitControlsImpl>(null);
  const automaticRouteFailureTriggered = useRef(false);
  const [rainActive, setRainActive] = useState(false);
  const [rainSeconds, setRainSeconds] = useState(0);
  const [failedNodes, setFailedNodes] = useState<number[]>([]);
  const [failoverAt, setFailoverAt] = useState<number | null>(null);
  const [boothPanelOpen, setBoothPanelOpen] = useState(false);
  const [routePanelOpen, setRoutePanelOpen] = useState(false);
  const routeAOffline = failedNodes.some((node) => node < 6);
  const routeBOffline = failedNodes.some((node) => node >= 6);
  const networkOffline = routeAOffline && routeBOffline;

  const toggleNode = (node: number) => {
    const nodeWasFailed = failedNodes.includes(node);
    const next = nodeWasFailed ? failedNodes.filter((failed) => failed !== node) : [...failedNodes, node];
    const nextRouteAOffline = next.some((failed) => failed < 6);
    const nextNetworkOffline = nextRouteAOffline && next.some((failed) => failed >= 6);
    setFailedNodes(next);
    setFailoverAt(
      networkOffline && !nextNetworkOffline
        ? rainSeconds
        : !routeAOffline && nextRouteAOffline
          ? rainSeconds
          : nextRouteAOffline
            ? failoverAt
            : null,
    );
  };

  useEffect(() => {
    if (!rainActive) {
      setRainSeconds(0);
      return;
    }
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      setRainSeconds((performance.now() - startedAt) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [rainActive]);

  useEffect(() => {
    const floodSpread = Math.min(rainSeconds / 10, 1);
    if (!rainActive || floodSpread < ROUTE_A_FAILURE_FLOOD_LEVEL || automaticRouteFailureTriggered.current) return;

    automaticRouteFailureTriggered.current = true;
    if (failedNodes.includes(2)) return;

    setFailedNodes((nodes) => nodes.includes(2) ? nodes : [...nodes, 2]);
    if (!routeAOffline) setFailoverAt(rainSeconds);
  }, [failedNodes, rainActive, rainSeconds, routeAOffline]);

  const adjustZoom = (factor: number) => {
    const orbit = controls.current;
    if (!orbit) return;
    orbit.object.position.sub(orbit.target).multiplyScalar(factor).add(orbit.target);
    orbit.update();
  };

  const resetCamera = () => controls.current?.reset();

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Bengaluru Urban Observatory home">
          <span className="brand-mark"><Waves size={19} strokeWidth={1.7} /></span>
          <span className="brand-copy">
            <span className="eyebrow">URBAN RESILIENCE LAB <i /></span>
            <span className="brand-title">Bengaluru <b>·</b> Flood Observatory</span>
          </span>
        </a>
        <div className="topbar-meta">
          <span className="live-status"><i /> ENVIRONMENT PREVIEW</span>
          <span className="topbar-divider" />
          <span className="time-stamp">DIGITAL TWIN <b>01</b></span>
        </div>
      </header>

      <section className="scene-container" aria-label="Interactive 3D Bengaluru-inspired city environment">
        <Canvas
          shadows="basic"
          dpr={[1, 1.5]}
          gl={{ antialias: true, powerPreference: "high-performance" }}
          camera={{ position: [270, 308, 285], fov: 46, near: 0.1, far: 1400 }}
        >
          <CityScene
            rainActive={rainActive}
            rainSeconds={rainSeconds}
            failedNodes={failedNodes}
            failoverAt={failoverAt}
            onToggleNode={toggleNode}
          />
          <OrbitControls
            ref={controls}
            makeDefault
            target={[0, 0, 0]}
            enableDamping
            dampingFactor={0.075}
            minDistance={28}
            maxDistance={1050}
            minPolarAngle={0.18}
            maxPolarAngle={Math.PI / 2.04}
            rotateSpeed={0.48}
            panSpeed={0.65}
            zoomSpeed={0.72}
          />
        </Canvas>

        <div className="scene-wash" />
        <div className="scene-topline">
          <div className="map-title">
            <span className="map-index">01</span>
            <span><b>CONNECTED WATERSHED</b><small>URBAN LANDSCAPE / CONCEPT MODEL</small></span>
          </div>
          <div className="map-meta"><span className="meta-chip"><i /> LIVE SCENE</span><span>12.97° N&nbsp; 77.59° E</span></div>
        </div>

        <div className="scene-sidecard">
          <div className="sidecard-kicker"><Activity size={13} /> OBSERVATION AREA</div>
          <div className="sidecard-value">84.6 <small>km²</small></div>
          <div className="sidecard-caption">Conceptual lake cascade</div>
          <div className="sidecard-divider" />
          <div className="sidecard-stat"><span>CASCADE LAKES</span><b>05 <i>linked</i></b></div>
          <div className="sidecard-stat"><span>MESH NODES</span><b>{12 - failedNodes.length} <i className={failedNodes.length === 0 ? "green" : ""}>{failedNodes.length === 0 ? "online" : `online · ${failedNodes.length} off`}</i></b></div>
          <div className="sidecard-stat"><span>NETWORK</span><b><i className="green">SELF-HEALING</i></b></div>
          <div className="sidecard-stat"><span>TERRAIN</span><b>650–940 <i>m AMSL</i></b></div>
        </div>

        <button
          type="button"
          className={`rain-toggle${rainActive ? " is-active" : ""}`}
          role="switch"
          aria-checked={rainActive}
          onClick={() => {
            automaticRouteFailureTriggered.current = false;
            setRainActive((active) => !active);
            setRainSeconds(0);
            setFailoverAt(routeAOffline ? 0 : null);
          }}
        >
          <span className="rain-icon"><CloudRain size={16} /></span>
          <span className="rain-copy">
            <b>{rainActive ? "HEAVY RAINFALL" : "RAINFALL SIMULATION"}</b>
            <small>{rainActive ? "MONSOON EVENT · ACTIVE" : "TAP TO START MONSOON"}</small>
          </span>
          <span className="toggle-track"><i /></span>
        </button>

        <div className={`alert-flow${rainActive ? " is-active" : ""}`}>
          <div className="alert-flow-head">
            <span className="alert-pulse" />
            <b>{!rainActive
              ? "FLOOD ALERT STANDBY"
              : networkOffline
                ? "NETWORK OUTAGE · OPEN BOOTH PANEL"
                : routeAOffline
                ? (rainSeconds - (failoverAt ?? rainSeconds) < 8 ? "RELAY DOWN · REROUTING ALERT" : "ALERT RECEIVED VIA ROUTE B")
                : rainSeconds < 2
                  ? "HEAVY RAIN · FLOOD WATER RISING"
                  : rainSeconds < 12
                    ? "UPSTREAM ALERT IN TRANSIT"
                    : "ALERT RECEIVED · DOWNSTREAM"}</b>
          </div>
          <div className="alert-route">
            <span>UPSTREAM</span><i /><i /><i /><span>GATEWAY</span>
          </div>
          <div className="alert-flow-foot">
            <span>{rainActive ? `MONSOON ${Math.floor(rainSeconds).toString().padStart(2, "0")}s` : "START RAIN TO SEND ALERT"}</span>
            {rainActive && <span>{networkOffline ? "NO ROUTE AVAILABLE" : routeAOffline ? "ROUTE B · FAILOVER" : rainSeconds < 12 ? "ROUTE A · PRIMARY" : "PACKET DELIVERED"}</span>}
          </div>
          <div className="flood-meter">
            <span>FLOOD SPREAD</span>
            <i><b style={{ width: `${Math.min(rainSeconds * 10, 100)}%` }} /></i>
            <strong>{rainActive ? `${Math.min(Math.floor(rainSeconds * 10), 100)}%` : "OFF"}</strong>
          </div>
        </div>

        <div className="panel-launchers">
          <button
            className={`panel-launcher${routePanelOpen ? " is-open" : ""}`}
            type="button"
            aria-expanded={routePanelOpen}
            aria-controls="route-panel"
            onClick={() => {
              setRoutePanelOpen((open) => !open);
              setBoothPanelOpen(false);
            }}
          >
            <Wifi size={13} /> ROUTE STATUS
          </button>
          <button
            className={`panel-launcher booth-launcher${networkOffline ? " has-alert" : ""}${boothPanelOpen ? " is-open" : ""}`}
            type="button"
            aria-expanded={boothPanelOpen}
            aria-controls="booth-panel"
            onClick={() => {
              setBoothPanelOpen((open) => !open);
              setRoutePanelOpen(false);
            }}
          >
            {networkOffline && <AlertTriangle size={13} />}
            BOOTH PANEL{networkOffline ? " · ALERT" : ""}
          </button>
        </div>
        {routePanelOpen && (
          <section className="route-console" id="route-panel" aria-label="Mesh route status and controls">
            <div className="route-console-title"><Wifi size={14} /> ROUTE FAILOVER <button type="button" aria-label="Close route status" onClick={() => setRoutePanelOpen(false)}><X size={14} /></button></div>
            <div className={`route-row${routeAOffline ? " is-failed" : " is-active"}`}>
              <i /> <b>ROUTE A</b><span>{routeAOffline ? "FAILED · RELAY OFFLINE" : "ACTIVE · PRIMARY PATH"}</span>
            </div>
            {routeAOffline && (
              <div className={`route-row backup${routeBOffline ? " is-failed" : " is-active"}`}>
                <i /> <b>ROUTE B</b><span>{routeBOffline ? "FAILED · RELAY OFFLINE" : "ACTIVE · FAILOVER PATH"}</span>
              </div>
            )}
            <button className="node-power-button" type="button" onClick={() => toggleNode(2)}>
              {failedNodes.includes(2) ? <Wifi size={13} /> : <WifiOff size={13} />}
              {failedNodes.includes(2) ? "RESTORE RELAY R03 · ROUTE A" : "SHUT DOWN RELAY R03 · ROUTE A"}
            </button>
            {routeAOffline && (
              <button className="node-power-button backup-power-button" type="button" onClick={() => toggleNode(8)}>
                {failedNodes.includes(8) ? <Wifi size={13} /> : <WifiOff size={13} />}
                {failedNodes.includes(8) ? "RESTORE RELAY R09 · ROUTE B" : "SHUT DOWN RELAY R09 · ROUTE B"}
              </button>
            )}
            <small>{routeAOffline && !routeBOffline ? "Alert traffic has failed over to the active alternate path." : "Use the relay controls or touch a relay in the scene to simulate a node outage."}</small>
          </section>
        )}
        {boothPanelOpen && (
          <section className="booth-alert-panel" id="booth-panel" aria-label="Booth alert panel">
            <div className="route-console-title"><AlertTriangle size={14} /> BOOTH ALERTS <button type="button" aria-label="Close booth panel" onClick={() => setBoothPanelOpen(false)}><X size={14} /></button></div>
            {networkOffline ? (
              <div className="booth-outage-alert" role="alert">
                <AlertTriangle size={17} />
                <span><b>CRITICAL · ALERT NOT DELIVERED</b><small>Both mesh routes are down. Restore a relay from Route Status to reconnect the gateway.</small></span>
              </div>
            ) : (
              <div className="booth-status-message">
                <span className="booth-status-indicator" />
                <span>
                  <b>{rainActive
                    ? routeAOffline
                      ? (rainSeconds - (failoverAt ?? rainSeconds) < 8 ? "ALERT REROUTING" : "ALERT DELIVERED · ROUTE B")
                      : rainSeconds < 12 ? "FLOOD ALERT IN TRANSIT" : "ALERT DELIVERED · ROUTE A"
                    : "NO ACTIVE BOOTH ALERT"}
                  </b>
                  <small>{rainActive
                    ? routeAOffline
                      ? "Route B is carrying the upstream flood warning."
                      : "The downstream gateway is monitoring the connected lake cascade."
                    : "Alerts will appear here if a network outage prevents delivery."}
                  </small>
                </span>
              </div>
            )}
          </section>
        )}

        <div className="map-scale"><span className="scale-line" /><span>2 KM</span><span className="scale-coordinates">BENGALURU, INDIA</span></div>

        <div className="camera-controls" aria-label="Camera controls">
          <button type="button" onClick={() => adjustZoom(0.78)} title="Zoom in" aria-label="Zoom in"><Plus size={16} /></button>
          <button type="button" onClick={() => adjustZoom(1.28)} title="Zoom out" aria-label="Zoom out"><Minus size={16} /></button>
          <span className="control-rule" />
          <button type="button" onClick={resetCamera} title="Reset camera" aria-label="Reset camera"><RotateCcw size={15} /></button>
        </div>

        <div className="scene-legend">
          <span><i className="legend-dot sensor" /> MESH LINK</span>
          <span><i className="legend-line water" /> LAKE FLOW</span>
          <span><i className="legend-dot gateway" /> GATEWAY</span>
        </div>
        <div className="compass" aria-hidden="true"><span>N</span><LocateFixed size={19} strokeWidth={1.2} /></div>

        <div className="lake-disclaimer">Conceptual Bengaluru-inspired lake cascade · not a geographic reconstruction</div>
      </section>

      <footer className="bottom-bar">
        <div className="environment-note"><span className="note-icon"><Radio size={14} /></span><span><b>SELF-HEALING MESH</b><small>Route A active · Route B activates automatically on failover</small></span></div>
        <div className="interaction-hint"><span>DRAG <i>ORBIT</i></span><span>SCROLL <i>ZOOM</i></span><span>RIGHT-DRAG <i>PAN</i></span></div>
      </footer>
    </main>
  );
}
