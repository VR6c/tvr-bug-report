"use client";

/**
 * BITS — realtime notifications. Subscribes to a sealed Neon Realtime query of
 * the session user's notifications; on any change it refetches the bell data and
 * toasts newly arrived items. Renders nothing (the 15s poll remains) when
 * NEXT_PUBLIC_NEON_REALTIME_URL is unset or the sealed query can't be fetched.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createRealtimeClient, type SealedLiveQuery } from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import type { NotificationLiveRow } from "@/lib/types";

const REALTIME_URL = process.env.NEXT_PUBLIC_NEON_REALTIME_URL;

type Sealed = SealedLiveQuery<NotificationLiveRow>;

function Listener({ sealed }: { sealed: Sealed }) {
  const queryClient = useQueryClient();
  const refreshQuery = useCallback(() => api.sealNotificationsLive(), []);
  const { data } = useLiveQuery(sealed, { refreshQuery });
  const maxSeenId = useRef<number | null>(null);

  useEffect(() => {
    if (!data) return;
    const maxId = data.reduce((max, row) => Math.max(max, row.id), 0);
    const previous = maxSeenId.current;
    maxSeenId.current = maxId;

    void queryClient
      .fetchQuery({
        queryKey: ["notifications"],
        queryFn: () => api.listNotifications(),
        staleTime: 0,
      })
      .then((res) => {
        queryClient.setQueryData(["notifications"], res);
        if (previous === null || maxId <= previous) return;
        const latest = res.data.find((n) => !n.isRead && n.id > previous);
        if (latest) toast(latest.message);
      })
      .catch(() => {
        /* the 15s poll will catch up */
      });
  }, [data, queryClient]);

  return null;
}

export function RealtimeNotifications() {
  const [client] = useState(() =>
    REALTIME_URL ? createRealtimeClient({ url: REALTIME_URL }) : null,
  );
  const [sealed, setSealed] = useState<Sealed | null>(null);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    api.sealNotificationsLive().then(
      (s) => {
        if (!cancelled) setSealed(s);
      },
      () => {
        /* realtime unavailable — polling still works */
      },
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  if (!client || !sealed) return null;
  return (
    <RealtimeProvider client={client}>
      <Listener sealed={sealed} />
    </RealtimeProvider>
  );
}
