"use client";

/**
 * BITS — notification bell with unread badge, mark-all-read and jump-to-ticket.
 */
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  ClipboardCheck,
  MessageCircle,
  AtSign,
  MessageCircleQuestion,
  Reply,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { RealtimeNotifications } from "@/components/bits/realtime-notifications";
import { useMarkNotificationsRead, useNotifications } from "@/lib/queries";
import { formatICT } from "@/lib/ict";
import type { NotificationDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/store/ui";
import { Bell } from "lucide-react";

const TYPE_ICONS: Record<NotificationDTO["type"], { Icon: LucideIcon; className: string }> = {
  NEED_INFO: { Icon: MessageCircleQuestion, className: "text-info-soft-foreground" },
  READY_FOR_QA: { Icon: ClipboardCheck, className: "text-success-soft-foreground" },
  ASSIGNED: { Icon: UserPlus, className: "text-warn-soft-foreground" },
  COMMENT: { Icon: MessageCircle, className: "text-muted-foreground" },
  MENTION: { Icon: AtSign, className: "text-info-soft-foreground" },
  REPLY: { Icon: Reply, className: "text-info-soft-foreground" },
};

function NotificationItem({
  notification,
  onOpen,
}: {
  notification: NotificationDTO;
  onOpen: () => void;
}) {
  const { Icon, className } = TYPE_ICONS[notification.type];
  const unread = !notification.isRead;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex w-full items-start gap-2.5 border-b px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-accent",
        unread ? "font-medium" : "text-muted-foreground",
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-sm">{notification.message}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
          <span className="font-mono">{formatICT(notification.createdAt)}</span>
          {unread && (
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden />
              unread
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

export function NotificationsBell() {
  const notifications = useNotifications();
  const markRead = useMarkNotificationsRead();
  const setSelectedBugId = useUiStore((s) => s.setSelectedBugId);
  const [open, setOpen] = useState(false);

  const items = notifications.data?.data ?? [];
  const unreadCount = notifications.data?.unreadCount ?? 0;

  return (
    <>
    <RealtimeNotifications />
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-10 sm:size-9"
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : "Notifications"
          }
        >
          <Bell className="size-4" aria-hidden />
          {unreadCount > 0 && (
            <Badge
              className="absolute -top-1 -right-1 h-5 min-w-5 px-1 text-[10px] tabular-nums"
              variant="destructive"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Button
            variant="ghost"
            size="sm"
            className="h-8"
            disabled={unreadCount === 0 || markRead.isPending}
            onClick={() => markRead.mutate()}
          >
            Mark all read
          </Button>
        </div>
        <div className="scrollbar-thin max-h-[min(24rem,60dvh)] overflow-y-auto">
          {items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              No notifications yet — you are all caught up
            </p>
          ) : (
            items.map((n) => (
              <NotificationItem
                key={n.id}
                notification={n}
                onOpen={() => {
                  setSelectedBugId(n.bugReportId);
                  setOpen(false);
                }}
              />
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
    </>
  );
}
