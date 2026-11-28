import React from "react";
import { Modal, View, ScrollView, TouchableOpacity } from "react-native";
import { Sparkles, Wrench, Zap, X, History } from "lucide-react-native";
import type {
  PlatformReleaseNotes,
  ReleaseNoteKind,
} from "@common/config/releaseNotes";
import { Typography, Button } from "../native/ui";
import { useAppTheme } from "../mobile/theme";

interface WhatsNewModalProps {
  visible: boolean;
  onClose: () => void;
  notes: PlatformReleaseNotes[];
  currentVersion: string;
  mode?: "update" | "history";
  hasMoreHistory?: boolean;
  onViewAllHistory?: () => void;
}

const KIND_META: Record<
  ReleaseNoteKind,
  {
    label: string;
    badgeBg: string;
    badgeText: string;
    iconColor: string;
    Icon: typeof Sparkles;
  }
> = {
  feature: {
    label: "New",
    badgeBg: "bg-emerald-500/15 border-emerald-500/30",
    badgeText: "text-emerald-500",
    iconColor: "#10b981",
    Icon: Sparkles,
  },
  improvement: {
    label: "Improved",
    badgeBg: "bg-sky-500/15 border-sky-500/30",
    badgeText: "text-sky-500",
    iconColor: "#0ea5e9",
    Icon: Zap,
  },
  fix: {
    label: "Fixed",
    badgeBg: "bg-amber-500/15 border-amber-500/30",
    badgeText: "text-amber-500",
    iconColor: "#f59e0b",
    Icon: Wrench,
  },
};

export function WhatsNewModal({
  visible,
  onClose,
  notes,
  currentVersion,
  mode = "update",
  hasMoreHistory = false,
  onViewAllHistory,
}: WhatsNewModalProps) {
  const { themeVars, themeClassName, palette } = useAppTheme();
  const cleanVersion = String(currentVersion || "").replace(/^v/i, "");

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        className={`${themeClassName} flex-1 items-center justify-center px-5`}
        style={[{ backgroundColor: "rgba(0,0,0,0.65)" }, themeVars]}
      >
        <View
          className="w-full max-w-md rounded-2xl bg-card border border-border overflow-hidden shadow-2xl"
          style={{ maxHeight: "82%" }}
        >
          {/* Header */}
          <View className="px-5 pt-5 pb-4 border-b border-border flex-row items-start justify-between">
            <View className="flex-row items-center gap-3 flex-1 pr-2">
              <View className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 items-center justify-center">
                <Sparkles size={20} color="#e11d48" />
              </View>
              <View className="flex-1">
                <View className="flex-row items-center flex-wrap gap-2">
                  <Typography className="text-base font-bold text-foreground">
                    {mode === "history"
                      ? "Mobile Release Notes"
                      : "What's New in AutaKimi"}
                  </Typography>
                  <View className="px-2 py-0.5 rounded-full bg-primary/15 border border-primary/30">
                    <Typography className="text-[10px] font-bold text-primary">
                      v{cleanVersion}
                    </Typography>
                  </View>
                </View>
                <Typography className="text-xs text-muted-foreground mt-0.5">
                  {mode === "history"
                    ? "Changes tailored for AutaKimi Mobile."
                    : "Here is what changed on Mobile in this update."}
                </Typography>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              className="p-1.5 rounded-full bg-secondary"
              accessibilityLabel="Close What's New"
            >
              <X size={16} color={palette.mutedForeground} />
            </TouchableOpacity>
          </View>

          {/* Body */}
          <ScrollView
            className="px-5 py-4"
            contentContainerStyle={{ gap: 16, paddingBottom: 8 }}
            showsVerticalScrollIndicator={false}
          >
            {notes.length === 0 ? (
              <View className="py-8 items-center">
                <Typography className="text-sm font-semibold text-foreground text-center">
                  No Mobile notes recorded yet
                </Typography>
                <Typography className="text-xs text-muted-foreground text-center mt-1">
                  Release highlights for Android/Mobile updates will appear here.
                </Typography>
              </View>
            ) : (
              notes.map((release) => (
                <View key={release.version} className="gap-2.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Typography className="text-xs font-bold text-primary uppercase tracking-wider">
                      v{release.version}
                    </Typography>
                    <Typography className="text-[11px] text-muted-foreground">
                      {release.date}
                    </Typography>
                  </View>
                  {release.summary ? (
                    <Typography className="text-xs text-muted-foreground -mt-1">
                      {release.summary}
                    </Typography>
                  ) : null}

                  <View className="gap-2">
                    {release.items.map((item, idx) => {
                      const meta = KIND_META[item.kind] || KIND_META.improvement;
                      const Icon = meta.Icon;
                      return (
                        <View
                          key={`${release.version}-${idx}`}
                          className="p-3 rounded-xl bg-secondary/50 border border-border flex-row items-start gap-2.5"
                        >
                          <View className="w-7 h-7 rounded-lg bg-card border border-border items-center justify-center mt-0.5">
                            <Icon size={14} color={meta.iconColor} />
                          </View>
                          <View className="flex-1 gap-1">
                            <View className="flex-row items-center flex-wrap gap-1.5">
                              <View
                                className={`px-1.5 py-0.5 rounded border ${meta.badgeBg}`}
                              >
                                <Typography
                                  className={`text-[9px] font-bold uppercase ${meta.badgeText}`}
                                >
                                  {meta.label}
                                </Typography>
                              </View>
                              <Typography className="text-xs font-bold text-foreground">
                                {item.title}
                              </Typography>
                            </View>
                            <Typography className="text-xs text-muted-foreground leading-relaxed">
                              {item.description}
                            </Typography>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          {/* Footer */}
          <View className="px-5 py-3.5 border-t border-border flex-row items-center justify-between gap-3">
            {mode === "update" && hasMoreHistory && onViewAllHistory ? (
              <TouchableOpacity
                onPress={onViewAllHistory}
                className="flex-row items-center gap-1.5 px-2 py-1.5"
              >
                <History size={14} color={palette.mutedForeground} />
                <Typography className="text-xs font-semibold text-muted-foreground">
                  View History
                </Typography>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <Button title="Got it" size="sm" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
