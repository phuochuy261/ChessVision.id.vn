import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type EngineSource = 'offline' | 'online';
const EngineContext = createContext<{ engineSource: EngineSource; setEngineSource: (source: EngineSource) => void } | null>(null);

export function EngineProvider({ children }: { children: ReactNode }) {
  const [engineSource, setEngineState] = useState<EngineSource>(() => localStorage.getItem('engineSource') === 'online' ? 'online' : 'offline');
  const value = useMemo(() => ({ engineSource, setEngineSource: (source: EngineSource) => { localStorage.setItem('engineSource', source); setEngineState(source); } }), [engineSource]);
  return <EngineContext.Provider value={value}>{children}</EngineContext.Provider>;
}

export function useEngine() {
  const value = useContext(EngineContext);
  if (!value) throw new Error('useEngine must be used within EngineProvider');
  return value;
}
