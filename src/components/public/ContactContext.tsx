"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export interface ActiveCostumeContact {
  slug: string;
  title: string;
  characterName: string;
  sizeLabel: string;
}

interface ContactContextValue {
  activeCostume: ActiveCostumeContact | null;
  setActiveCostume: (costume: ActiveCostumeContact | null) => void;
}

const ContactContext = createContext<ContactContextValue | null>(null);

export function ContactContextProvider({ children }: { children: ReactNode }) {
  const [activeCostume, setActiveCostume] = useState<ActiveCostumeContact | null>(null);
  const value = useMemo(
    () => ({ activeCostume, setActiveCostume }),
    [activeCostume]
  );

  return <ContactContext.Provider value={value}>{children}</ContactContext.Provider>;
}

export function useContactContext(): ContactContextValue {
  const ctx = useContext(ContactContext);
  if (!ctx) {
    return {
      activeCostume: null,
      setActiveCostume: () => undefined,
    };
  }
  return ctx;
}

export function ContactCostumeBinder({ costume }: { costume: ActiveCostumeContact }) {
  const { setActiveCostume } = useContactContext();
  const { slug, title, characterName, sizeLabel } = costume;

  useEffect(() => {
    setActiveCostume({ slug, title, characterName, sizeLabel });
    return () => {
      setActiveCostume(null);
    };
  }, [slug, title, characterName, sizeLabel, setActiveCostume]);

  return null;
}
