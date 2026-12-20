import { i18n } from '../core/i18n';
import type { LiveFlight } from '../core/liveWorldData';
import type { TelemetryFrame } from '../core/telemetry';

interface Airport {
  municipality?: string;
  name?: string;
  iata_code?: string;
  icao_code?: string;
}
const shortAirport = (a?: Airport) =>
  a?.municipality || a?.name || a?.iata_code || a?.icao_code || (i18n.getLocale() === 'en' ? 'Unknown' : 'Okänd');

const cleanRouteCity = (label: string) => label.split(' · ')[0].trim();

interface FlightButtonEntry {
  button: HTMLButtonElement;
  span: HTMLSpanElement | null;
  label: string;
  isStarman: boolean;
  badgeText: string;
  hidden: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
}

export class FlightStars {
  private root = document.createElement('div');
  private panel = document.createElement('section');
  private buttons = new Map<string, FlightButtonEntry>();
  private flights = new Map<string, LiveFlight>();
  private selected = '';
  private routes = new Map<string, { routeText: string; airline?: string }>();

  constructor(container: HTMLElement) {
    this.root.className = 'flight-stars';
    this.panel.className = 'flight-details';
    this.panel.hidden = true;
    this.panel.setAttribute('aria-live', 'polite');
    for (const event of ['pointerdown', 'pointerup', 'click']) {
      this.root.addEventListener(event, e => e.stopPropagation());
    }
    this.root.append(this.panel);
    container.append(this.root);
  }

  openFlight(id: string): void {
    void this.show(id);
  }

  private button(id: string, label: string, badgeLabel?: string): FlightButtonEntry {
    let entry = this.buttons.get(id);
    if (!entry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = id === 'pole' ? 'flight-star pole-star' : 'flight-star';
      button.textContent = id === 'pole' ? '✧ N' : `✈ ${badgeLabel ?? label}`;
      button.onclick = e => {
        e.stopPropagation();
        void this.show(id);
      };
      this.root.append(button);
      entry = {
        button,
        span: null,
        label: '',
        isStarman: false,
        badgeText: '',
        hidden: false,
        left: NaN,
        top: NaN,
        width: NaN,
        height: NaN,
      };
      this.buttons.set(id, entry);
    }
    if (entry.label !== label) {
      entry.label = label;
      entry.button.setAttribute('aria-label', label);
      entry.button.title = label;
    }
    return entry;
  }

  private async show(id: string): Promise<void> {
    // Reports are pooled and reassigned as the visible list changes. Keep
    // this selection stable while the asynchronous route lookup is pending.
    const report = this.flights.get(id);
    const flight = report && { ...report };
    if (!flight && id !== 'pole') return;
    this.selected = id;
    this.panel.hidden = false;

    const isEn = i18n.getLocale() === 'en';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = isEn ? 'Close ×' : 'Stäng ×';
    close.onclick = () => {
      this.selected = '';
      this.panel.hidden = true;
      this.buttons.get(id)?.button.focus();
    };

    const title = document.createElement('strong');
    if (!flight) {
      title.textContent = isEn ? '🧭 North Pole' : '🧭 Nordpolen';
      const note = document.createElement('div');
      note.textContent = isEn ? 'Geographic North · 90° N' : 'Geografisk nord · 90° N';
      this.panel.replaceChildren(close, title, note);
      return;
    }

    const cachedRoute = this.routes.get(flight.callsign);
    const airlineName = flight.airline || cachedRoute?.airline;
    const flightTitle = (name?: string) =>
      `✈ ${name ? name + ' · ' : ''}${flight.callsign}${flight.isLive ? '' : ' · Demo'}`;
    title.textContent = flightTitle(airlineName);

    const route = document.createElement('div');
    const trees = Math.max(50, Math.round(flight.altitudeM / 15));
    const height = document.createElement('div');
    height.className = 'flight-twist';
    const treesStr = trees.toLocaleString(isEn ? 'en-US' : 'sv-SE');
    height.textContent = isEn ? `🎄 ${treesStr} Christmas trees high` : `🎄 ${treesStr} julgranar högt`;
    this.panel.replaceChildren(close, title, route, height);

    const seededRoute =
      flight.originLabel && flight.destinationLabel
        ? `🛫 ${cleanRouteCity(flight.originLabel)} → ${cleanRouteCity(flight.destinationLabel)}`
        : undefined;

    if (cachedRoute) {
      route.textContent = cachedRoute.routeText;
      return;
    }

    if (seededRoute && flight.routeResolved) {
      route.textContent = seededRoute;
      return;
    }

    route.textContent = seededRoute || (isEn ? '🛫 Loading route…' : '🛫 Hämtar rutt…');

    try {
      const res = await fetch('https://api.adsbdb.com/v0/callsign/' + encodeURIComponent(flight.callsign), {
        signal: AbortSignal.timeout(6500),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()).response?.flightroute;
      if (!data) throw new Error();
      const text = `🛫 ${shortAirport(data.origin)} → ${shortAirport(data.destination)}`;
      const resolvedAirline = data.airline?.name as string | undefined;
      this.routes.set(flight.callsign, { routeText: text, airline: resolvedAirline });
      if (this.selected === id) {
        if (resolvedAirline) title.textContent = flightTitle(resolvedAirline);
        route.textContent = text;
      }
    } catch {
      if (this.selected === id && !seededRoute) {
        route.textContent = isEn ? 'Route unavailable' : 'Rutt saknas';
      }
    }
  }

  update(
    flights: LiveFlight[],
    car: TelemetryFrame,
    project?: (flight: LiveFlight) => { x: number; y: number; visible: boolean; width?: number; height?: number }
  ): void {
    this.flights.clear();
    const isEn = i18n.getLocale() === 'en';
    const pole = this.button('pole', isEn ? 'Show North Pole' : 'Visa Nordpolen');
    const poleHidden = !!project;
    if (pole.hidden !== poleHidden) {
      pole.hidden = poleHidden;
      pole.button.hidden = poleHidden;
    }

    for (let i = 0; i < flights.length; i++) {
      const f = flights[i];
      const id = f.hex || f.callsign;
      this.flights.set(id, f);
      const name = f.isLive ? f.callsign : f.callsign + ' · Demo';
      const entry = this.button(id, isEn ? `Show flight ${name}` : `Visa flyg ${name}`, name);
      const btn = entry.button;
      if (project) {
        if (!entry.isStarman) {
          entry.isStarman = true;
          btn.classList.add('starman-marker');
        }
        if (!entry.span) {
          entry.span = document.createElement('span');
          btn.replaceChildren(entry.span);
        }
        const badgeText = `🚀 ${name}`;
        if (entry.badgeText !== badgeText) {
          entry.badgeText = badgeText;
          entry.span.textContent = badgeText;
        }
        const p = project(f);
        const hidden = !p.visible;
        if (entry.hidden !== hidden) {
          entry.hidden = hidden;
          btn.hidden = hidden;
        }
        if (!hidden) {
          const left = p.x;
          const top = p.y;
          if (!(Math.abs(left - entry.left) < 0.05)) {
            entry.left = left;
            btn.style.left = left + '%';
          }
          if (!(Math.abs(top - entry.top) < 0.05)) {
            entry.top = top;
            btn.style.top = top + '%';
          }
          if (p.width !== undefined) {
            const width = Math.max(7.5, p.width);
            if (!(Math.abs(width - entry.width) < 0.05)) {
              entry.width = width;
              btn.style.width = width + '%';
            }
          }
          if (p.height !== undefined) {
            const height = Math.max(6.2, p.height);
            if (!(Math.abs(height - entry.height) < 0.05)) {
              entry.height = height;
              btn.style.height = height + '%';
            }
          }
        }
        continue;
      }
      const angle = f.isLive ? ((f.bearingDeg - car.headingDeg + 540) % 360) - 180 : ((f.bearingDeg + 180) % 360) - 180;
      const hidden = Math.abs(angle) > 85;
      if (entry.hidden !== hidden) {
        entry.hidden = hidden;
        btn.hidden = hidden;
      }
      if (!hidden) {
        const left = 50 + angle * 0.54;
        const elevation = Math.atan2(f.altitudeM, Math.max(1, f.distanceKm * 1000));
        const top = Math.max(12, 35 - elevation * 30);
        if (!(Math.abs(left - entry.left) < 0.05)) {
          entry.left = left;
          btn.style.left = left + '%';
        }
        if (!(Math.abs(top - entry.top) < 0.05)) {
          entry.top = top;
          btn.style.top = top + '%';
        }
      }
    }

    for (const [id, entry] of this.buttons) {
      if (id === 'pole' || this.flights.has(id)) continue;
      entry.button.remove();
      this.buttons.delete(id);
      if (this.selected === id) {
        this.panel.hidden = true;
        this.selected = '';
      }
    }
  }

  clear(): void {
    this.flights.clear();
    this.selected = '';
    this.panel.hidden = true;
    for (const [id, entry] of this.buttons) {
      if (id === 'pole') continue;
      entry.button.remove();
      this.buttons.delete(id);
    }
  }

  dispose(): void {
    this.root.remove();
  }
}
