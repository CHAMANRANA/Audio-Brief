import { useCallback, useEffect, useRef, useState } from "react";
import { listRecordings } from "../api/client";
import type { RecordingList } from "../types";
import { isProcessing } from "../utils/status";

interface State {
    key: string;
    data: RecordingList;
    error: string | null;
}

export function useRecordings(params: { search?: string; limit?: number; offset?: number }) {
    const { search = "", limit = 10, offset = 0 } = params;
    const key = `${search}|${limit}|${offset}`;
    const [state, setState] = useState<State | null>(null);
    const requestId = useRef(0);

    const refresh = useCallback(async () => {
        const id = ++requestId.current;
        try {
            const result = await listRecordings({ search, limit, offset });
            if (id === requestId.current) {
                setState({ key, data: result, error: null });
            }
        } catch (err) {
            if (id === requestId.current) {
                setState((prev) => ({
                    key,
                    data: prev?.data ?? { items: [], total: 0, limit, offset },
                    error: err instanceof Error ? err.message : "Failed to load recordings",
                }));
            }
        }
    }, [search, limit, offset, key]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const current = state?.key === key ? state : null;
    const data = current?.data ?? { items: [], total: 0, limit, offset };
    const loading = current === null;
    const error = current?.error ?? null;

    const hasProcessing = data.items.some(isProcessing);
    useEffect(() => {
        if (!hasProcessing) return;
        const timer = window.setInterval(() => {
            void refresh();
        }, 1500);
        return () => window.clearInterval(timer);
    }, [hasProcessing, refresh]);

    return { ...data, loading, error, refresh };
}
