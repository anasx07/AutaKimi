import React, { useEffect, useState } from "react";
import { Modal, View, ScrollView, TouchableOpacity } from "react-native";
import { Image } from "expo-image";
import {
  X,
  Megaphone,
  Sparkles,
  AlertTriangle,
  ArrowUpRight,
} from "lucide-react-native";
import type {
  AnnouncementActionRoute,
  AnnouncementKind,
  ResolvedAnnouncement,
} from "@common/config/announcements";
import { DataService } from "@renderer/shared/api";
import { Typography, Button } from "../native/ui";
import { useAppTheme } from "../mobile/theme";

interface AnnouncementModalProps {
  visible: boolean;
  announcement: ResolvedAnnouncement | null;
  onDismiss: () => void;
  onNavigate?: (route: AnnouncementActionRoute) => void;
}

const KIND_STYLES: Record<
  AnnouncementKind,
  { color: string; pillBg: string; pillText: string }
> = {
  announcement: {
    color: "#e11d48",
    pillBg: "bg-primary/15 border-primary/30",
    pillText: "text-primary",
  },
  feature: {
    color: "#10b981",
    pillBg: "bg-emerald-500/15 border-emerald-500/30",
    pillText: "text-emerald-500",
  },
  alert: {
    color: "#f59e0b",
    pillBg: "bg-amber-500/15 border-amber-500/30",
    pillText: "text-amber-500",
  },
};

export function AnnouncementModal({
  visible,
  announcement,
  onDismiss,
  onNavigate,
}: AnnouncementModalProps) {
  const { themeVars, themeClassName, palette } = useAppTheme();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [announcement?.id, announcement?.imageUrl]);

  if (!announcement) return null;

  const style = KIND_STYLES[announcement.kind] || KIND_STYLES.announcement;
  const hasCta = Boolean(
    announcement.ctaLabel && (announcement.ctaUrl || announcement.ctaAction),
  );

  const renderBadgeIcon = () => {
    if (announcement.kind === "feature") {
      return <Sparkles size={11} color={style.color} />;
    }
    if (announcement.kind === "alert") {
      return <AlertTriangle size={11} color={style.color} />;
    }
    return <Megaphone size={11} color={style.color} />;
  };

  const handleCta = () => {
    if (announcement.ctaUrl) {
      DataService.openExternal(announcement.ctaUrl);
    } else if (announcement.ctaAction && onNavigate) {
      onNavigate(announcement.ctaAction);
    }
    onDismiss();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View
        className={`${themeClassName} flex-1 items-center justify-center px-5`}
        style={[{ backgroundColor: "rgba(0,0,0,0.62)" }, themeVars]}
      >
        <View
          className="w-full max-w-md rounded-3xl bg-card border border-border overflow-hidden"
          style={{ maxHeight: "82%" }}
        >
          {announcement.imageUrl && !imageFailed ? (
            <View className="w-full h-40 bg-secondary/40 border-b border-border/60 overflow-hidden">
              <Image
                source={{ uri: announcement.imageUrl }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
                onError={() => setImageFailed(true)}
              />
            </View>
          ) : null}

          <View className="px-5 pt-5 pb-4 border-b border-border/70 flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <View
                className={`self-start flex-row items-center gap-1.5 px-2.5 py-0.5 rounded-full border ${style.pillBg}`}
              >
                {renderBadgeIcon()}
                <Typography
                  className={`text-[10px] font-bold uppercase tracking-wider ${style.pillText}`}
                >
                  {announcement.badge}
                </Typography>
              </View>
              <Typography variant="h2" className="font-bold text-xl mt-2">
                {announcement.title}
              </Typography>
            </View>
            <TouchableOpacity
              onPress={onDismiss}
              className="w-8 h-8 rounded-full bg-secondary/80 items-center justify-center"
              accessibilityLabel="Close"
            >
              <X size={16} color={palette.mutedForeground} />
            </TouchableOpacity>
          </View>

          <ScrollView className="px-5 py-4" showsVerticalScrollIndicator={false}>
            <Typography className="text-sm text-muted-foreground leading-6">
              {announcement.body}
            </Typography>
          </ScrollView>

          <View className="px-5 py-3.5 border-t border-border/60 bg-secondary/20 flex-row items-center justify-end gap-2.5">
            <Button
              title="Got it"
              variant={hasCta ? "outline" : "primary"}
              size="sm"
              onPress={onDismiss}
            />
            {hasCta ? (
              <Button
                title={announcement.ctaLabel || "Learn More"}
                variant="primary"
                size="sm"
                icon={<ArrowUpRight size={14} color="#ffffff" />}
                onPress={handleCta}
              />
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}
