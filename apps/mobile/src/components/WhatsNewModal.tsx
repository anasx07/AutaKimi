import React from "react";
import { Modal, View, ScrollView, TouchableOpacity } from "react-native";
import { X, ArrowUpRight, Star, Coffee } from "lucide-react-native";
import type {
  PlatformReleaseNotes,
  ReleaseNoteKind,
} from "@common/config/releaseNotes";
import { DataService } from "@renderer/shared/api";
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

const KIND_STYLES: Record<
  ReleaseNoteKind,
  { label: string; dotColor: string; pillBg: string; pillText: string }
> = {
  feature: {
    label: "New",
    dotColor: "#10b981",
    pillBg: "bg-emerald-500/10 border-emerald-500/25",
    pillText: "text-emerald-500",
  },
  improvement: {
    label: "Improved",
    dotColor: "#0ea5e9",
    pillBg: "bg-sky-500/10 border-sky-500/25",
    pillText: "text-sky-500",
  },
  fix: {
    label: "Fixed",
    dotColor: "#f59e0b",
    pillBg: "bg-amber-500/10 border-amber-500/25",
    pillText: "text-amber-500",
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
        style={[{ backgroundColor: "rgba(0,0,0,0.62)" }, themeVars]}
      >
        <View
          className="w-full max-w-md rounded-3xl bg-card border border-border overflow-hidden"
          style={{ maxHeight: "82%" }}
        >
          {/* Editorial Header */}
          <View className="px-5 pt-5 pb-4 border-b border-border/70 flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <View className="flex-row items-center gap-2">
                <Typography className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                  AutaKimi Mobile
                </Typography>
                <Typography className="text-[10px] text-muted-foreground/50">
                  •
                </Typography>
                <Typography className="text-[11px] font-bold text-primary">
                  v{cleanVersion}
                </Typography>
              </View>
              <Typography className="text-xl font-bold tracking-tight text-foreground mt-0.5">
                {mode === "history"
                  ? "Release Notes"
                  : `What’s new in v${cleanVersion}`}
              </Typography>
            </View>
            <TouchableOpacity
              onPress={onClose}
              className="p-1.5 rounded-lg bg-secondary/80"
              accessibilityLabel="Close What's New"
            >
              <X size={16} color={palette.mutedForeground} />
            </TouchableOpacity>
          </View>

          {/* Clean Divider-Based Rows */}
          <ScrollView
            className="px-5 py-4"
            contentContainerStyle={{ gap: 20, paddingBottom: 10 }}
            showsVerticalScrollIndicator={false}
          >
            {notes.length === 0 ? (
              <View className="py-10 items-center">
                <Typography className="text-sm font-semibold text-foreground text-center">
                  No Mobile release notes yet
                </Typography>
                <Typography className="text-xs text-muted-foreground text-center mt-1">
                  Changes from upcoming Android updates will appear here.
                </Typography>
              </View>
            ) : (
              notes.map((release) => (
                <View key={release.version}>
                  <View className="flex-row items-baseline justify-between gap-2 pb-2 border-b border-border/60">
                    <View className="flex-row items-baseline gap-2 flex-1">
                      <Typography className="text-xs font-bold text-foreground">
                        v{release.version}
                      </Typography>
                      {release.summary ? (
                        <Typography
                          className="text-xs text-muted-foreground flex-1"
                          numberOfLines={1}
                        >
                          {release.summary}
                        </Typography>
                      ) : null}
                    </View>
                    <Typography className="text-[11px] text-muted-foreground/75">
                      {release.date}
                    </Typography>
                  </View>

                  <View>
                    {release.items.map((item, idx) => {
                      const style = KIND_STYLES[item.kind] || KIND_STYLES.improvement;
                      const isLast = idx === release.items.length - 1;
                      return (
                        <View
                          key={`${release.version}-${idx}`}
                          className={`py-3 ${isLast ? "" : "border-b border-border/40"}`}
                        >
                          <View className="flex-row items-center gap-2 mb-1">
                            <View
                              className={`flex-row items-center gap-1.5 px-2 py-0.5 rounded-md border ${style.pillBg}`}
                            >
                              <View
                                style={{
                                  width: 5,
                                  height: 5,
                                  borderRadius: 99,
                                  backgroundColor: style.dotColor,
                                }}
                              />
                              <Typography
                                className={`text-[10px] font-semibold ${style.pillText}`}
                              >
                                {style.label}
                              </Typography>
                            </View>
                            <Typography className="text-[13.5px] font-semibold text-foreground flex-1">
                              {item.title}
                            </Typography>
                          </View>
                          <Typography className="text-xs text-muted-foreground leading-5">
                            {item.description}
                          </Typography>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          {/* Footer */}
          <View className="px-5 py-3.5 border-t border-border/60 bg-secondary/20 flex-row items-center justify-between gap-2">
            <View className="flex-row items-center flex-wrap gap-2 flex-1">
              {mode === "update" && hasMoreHistory && onViewAllHistory ? (
                <TouchableOpacity
                  onPress={onViewAllHistory}
                  className="flex-row items-center gap-1 py-1.5 mr-1"
                >
                  <Typography className="text-xs font-medium text-muted-foreground">
                    History
                  </Typography>
                  <ArrowUpRight size={13} color={palette.mutedForeground} />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() =>
                  DataService.openExternal("https://github.com/anasx07/AutaKimi")
                }
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border/70 bg-background/70"
              >
                <Star size={12} color="#f59e0b" />
                <Typography className="text-[11px] font-medium text-muted-foreground">
                  Star
                </Typography>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  DataService.openExternal("https://ko-fi.com/autakimi/goal?g=0")
                }
                className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border/70 bg-background/70"
              >
                <Coffee size={12} color="#e11d48" />
                <Typography className="text-[11px] font-medium text-muted-foreground">
                  Ko-fi
                </Typography>
              </TouchableOpacity>
            </View>
            <Button title="Continue" size="sm" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
