import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, ExternalLink, MapPin } from 'lucide-react';

interface ScoutLocation {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  notes: string;
}

const STUDIO_LOCATIONS: ScoutLocation[] = [
  {
    id: 'kathmandu-patan',
    name: 'Patan Durbar Square',
    category: 'Heritage Architecture',
    lat: 27.6727,
    lng: 85.3253,
    notes: 'Carved wooden struts, brick courtyards, golden temple silhouettes for animation background plates.',
  },
  {
    id: 'pokhara-phewa',
    name: 'Phewa Lake & Sarangkot Ridge',
    category: 'Mountain & Water',
    lat: 28.2096,
    lng: 83.9595,
    notes: 'Dawn mist over lake reflections framed against Annapurna massif.',
  },
  {
    id: 'ghandruk-village',
    name: 'Ghandruk Stone Village',
    category: 'Village Backdrop',
    lat: 28.3789,
    lng: 83.8069,
    notes: 'Terraced stone paths, slate roofs, Himalayan rhododendron trails.',
  },
];

function PlaceSearchControl({
  onPlaceSelected,
}: {
  onPlaceSelected: (place: { name: string; lat: number; lng: number; address: string }) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const placesLib = useMapsLibrary('places');
  const map = useMap();

  useEffect(() => {
    if (!placesLib || !hostRef.current) return;
    const container = hostRef.current;
    container.innerHTML = '';

    const PlaceAutocompleteCtor = (
      placesLib as unknown as {
        PlaceAutocompleteElement?: new (opts?: Record<string, unknown>) => HTMLElement;
      }
    ).PlaceAutocompleteElement;

    if (!PlaceAutocompleteCtor) return;
    const element = new PlaceAutocompleteCtor({});
    element.style.width = '100%';

    const handleSelect = async (event: Event) => {
      try {
        const placeEvent = event as unknown as {
          placePrediction?: { toPlace: () => { fetchFields: (o: { fields: string[] }) => Promise<void>; displayName?: string; formattedAddress?: string; location?: { lat: () => number; lng: () => number } } };
        };
        const place = placeEvent.placePrediction?.toPlace();
        if (!place) return;
        await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
        if (place.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          map?.panTo({ lat, lng });
          map?.setZoom(14);
          onPlaceSelected({
            name: place.displayName || 'Selected Location',
            lat,
            lng,
            address: place.formattedAddress || '',
          });
        }
      } catch {
        // Non-fatal autocomplete lookup error
      }
    };

    element.addEventListener('gmp-select', handleSelect);
    container.appendChild(element);

    return () => {
      element.removeEventListener('gmp-select', handleSelect);
      container.innerHTML = '';
    };
  }, [placesLib, map, onPlaceSelected]);

  return <div ref={hostRef} className="w-full" />;
}

export function MapsScoutView() {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [selectedLoc, setSelectedLoc] = useState<ScoutLocation>(STUDIO_LOCATIONS[0]);
  const [customPin, setCustomPin] = useState<ScoutLocation | null>(null);
  const [quotaBlocked, setQuotaBlocked] = useState<boolean>(Boolean(window.__gmpQuotaExceeded));

  const [groundQuery, setGroundQuery] = useState(
    'Quiet scenic courtyard architecture and parks near Patan Kathmandu for sketching story backdrops'
  );
  const [groundText, setGroundText] = useState('');
  const [groundPlaces, setGroundPlaces] = useState<
    Array<{ title: string; uri: string; reviewSnippets: Array<{ uri?: string; title?: string }> }>
  >([]);
  const [groundBusy, setGroundBusy] = useState(false);
  const [groundErr, setGroundErr] = useState<string | null>(null);

  useEffect(() => {
    const onQuota = () => setQuotaBlocked(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const handleGroundSearch = async () => {
    setGroundBusy(true);
    setGroundErr(null);
    try {
      const res = await fetch('/api/gemini/maps-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: groundQuery,
          lat: (customPin || selectedLoc).lat,
          lng: (customPin || selectedLoc).lng,
        }),
      });
      const data = (await res.json()) as {
        text?: string;
        places?: Array<{ title: string; uri: string; reviewSnippets: Array<{ uri?: string; title?: string }> }>;
        error?: string;
        hint?: string;
      };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setGroundText(data.text || '');
      setGroundPlaces(data.places || []);
    } catch (err) {
      setGroundErr(err instanceof Error ? err.message : 'Maps grounding lookup failed.');
    } finally {
      setGroundBusy(false);
    }
  };

  const activePin = customPin || selectedLoc;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-base font-bold flex items-center gap-2">
              <MapPin className="w-5 h-5 ws-accent-text" /> Location Scout & Maps Reference Studio
            </div>
            <p className="text-xs text-slate-500">
              Scout real-world filming & backdrop coordinates with Google Maps Platform and Gemini Maps Grounding.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {STUDIO_LOCATIONS.map((loc) => (
              <button
                key={loc.id}
                onClick={() => {
                  setCustomPin(null);
                  setSelectedLoc(loc);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  activePin.id === loc.id
                    ? 'ws-accent-bg text-slate-950 font-semibold'
                    : 'border border-slate-700 text-slate-400'
                }`}
              >
                {loc.name}
              </button>
            ))}
          </div>
        </div>

        {quotaBlocked && (
          <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs">
            Daily quota reached for the demo Maps key. See the banner above for steps to add your own Google Maps API key.
          </div>
        )}

        {!apiKey ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-xs text-amber-200 space-y-1.5">
            <div className="font-semibold">Google Maps API Key Required for Interactive Map</div>
            <div>
              Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in your AI Studio environment/secrets to render the interactive Google Map canvas. You can still use Gemini Maps Grounding below.
            </div>
          </div>
        ) : (
          <APIProvider apiKey={apiKey} language="en" region="US">
            <div className="space-y-3">
              <PlaceSearchControl
                onPlaceSelected={(place) =>
                  setCustomPin({
                    id: 'custom-search',
                    name: place.name,
                    category: 'Searched Location',
                    lat: place.lat,
                    lng: place.lng,
                    notes: place.address || 'Selected from Place Autocomplete',
                  })
                }
              />

              <div className="h-[400px] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  defaultCenter={{ lat: STUDIO_LOCATIONS[0].lat, lng: STUDIO_LOCATIONS[0].lng }}
                  center={{ lat: activePin.lat, lng: activePin.lng }}
                  defaultZoom={13}
                  gestureHandling="greedy"
                >
                  {STUDIO_LOCATIONS.map((loc) => (
                    <AdvancedMarker
                      key={loc.id}
                      position={{ lat: loc.lat, lng: loc.lng }}
                      onClick={() => {
                        setCustomPin(null);
                        setSelectedLoc(loc);
                      }}
                    >
                      <Pin background="#06b6d4" borderColor="#0f172a" glyphColor="#0f172a" />
                    </AdvancedMarker>
                  ))}
                  {customPin && (
                    <AdvancedMarker position={{ lat: customPin.lat, lng: customPin.lng }}>
                      <Pin background="#f59e0b" borderColor="#0f172a" glyphColor="#0f172a" />
                    </AdvancedMarker>
                  )}
                  <InfoWindow position={{ lat: activePin.lat, lng: activePin.lng }}>
                    <div className="text-slate-900 p-1 max-w-xs space-y-1">
                      <div className="font-bold text-xs">{activePin.name}</div>
                      <div className="text-[11px] text-slate-600">{activePin.notes}</div>
                    </div>
                  </InfoWindow>
                </GoogleMap>
              </div>
            </div>
          </APIProvider>
        )}
      </div>

      {/* GEMINI MAPS GROUNDING */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-3">
        <div className="text-sm font-semibold flex items-center gap-2">
          <Compass className="w-4 h-4 ws-accent-text" /> Nearby Reference Lookup (`gemini-4-hydrogen` + Google Maps)
        </div>
        <div className="flex gap-2">
          <input
            value={groundQuery}
            onChange={(e) => setGroundQuery(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
          />
          <button
            onClick={() => void handleGroundSearch()}
            disabled={groundBusy}
            className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold"
          >
            {groundBusy ? 'Scouting...' : 'Scout with Gemini Maps'}
          </button>
        </div>
        {groundErr && <div className="text-xs text-amber-300">{groundErr}</div>}
        {groundText && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-800 text-xs whitespace-pre-wrap">
            {groundText}
          </div>
        )}
        {groundPlaces.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {groundPlaces.map((p, idx) => (
              <div key={idx} className="p-3 rounded-lg border border-slate-700 text-xs space-y-1">
                <a
                  href={p.uri}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-cyan-300 hover:underline inline-flex items-center gap-1"
                >
                  {p.title} <ExternalLink className="w-3 h-3" />
                </a>
                {p.reviewSnippets.map((r, ri) => (
                  <div key={ri} className="text-[11px] text-slate-400">
                    {r.uri ? (
                      <a href={r.uri} target="_blank" rel="noreferrer" className="underline">
                        Review: {r.title || r.uri}
                      </a>
                    ) : (
                      r.title
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
