"use client";

import { createContext, useContext, useEffect, useState, useMemo, ReactNode } from "react";
import { api } from "./api";
import { useAuth } from "./auth-context";

interface FeaturesState {
    musicCNN: boolean;
    vibeEmbeddings: boolean;
    audiobookshelfEnabled: boolean;
    loading: boolean;
}

const defaultState: FeaturesState = {
    musicCNN: false,
    vibeEmbeddings: false,
    audiobookshelfEnabled: false,
    loading: true,
};

const FeaturesContext = createContext<FeaturesState | undefined>(undefined);

function sameFeatures(a: FeaturesState, b: FeaturesState): boolean {
    return a.musicCNN === b.musicCNN &&
        a.vibeEmbeddings === b.vibeEmbeddings &&
        a.audiobookshelfEnabled === b.audiobookshelfEnabled &&
        a.loading === b.loading;
}

export function FeaturesProvider({ children }: { children: ReactNode }) {
    const { isAuthenticated } = useAuth();
    const [state, setState] = useState<FeaturesState>(defaultState);

    useEffect(() => {
        if (!isAuthenticated) return;

        const fetchFeatures = () => {
            api.getFeatures()
                .then((features) => {
                    const next: FeaturesState = {
                        musicCNN: features.musicCNN,
                        vibeEmbeddings: features.vibeEmbeddings,
                        audiobookshelfEnabled: features.audiobookshelfEnabled,
                        loading: false,
                    };
                    // An unchanged answer keeps the same object: no consumer re-renders.
                    setState((prev) => (sameFeatures(prev, next) ? prev : next));
                })
                .catch((error) => {
                    console.error("Failed to fetch features:", error);
                    setState((prev) => (prev.loading ? { ...prev, loading: false } : prev));
                });
        };

        fetchFeatures();
        const interval = setInterval(fetchFeatures, 60000);
        return () => clearInterval(interval);
    }, [isAuthenticated]);

    const value = useMemo(() => state, [state]);

    return (
        <FeaturesContext.Provider value={value}>
            {children}
        </FeaturesContext.Provider>
    );
}

export function useFeatures(): FeaturesState {
    const context = useContext(FeaturesContext);
    if (!context) {
        throw new Error("useFeatures must be used within FeaturesProvider");
    }
    return context;
}
