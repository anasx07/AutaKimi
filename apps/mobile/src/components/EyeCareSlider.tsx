import { useState, useCallback, useRef } from "react";
import { View, PanResponder } from "react-native";
import { Typography } from "@mobile/native/ui";

export interface EyeCareSliderProps {
  label: string;
  value: number;
  max: number;
  disabled?: boolean;
  displayText: string;
  onChange: (nextValue: number) => void;
}

export const EyeCareSlider = ({
  label,
  value,
  max,
  disabled = false,
  displayText,
  onChange,
}: EyeCareSliderProps) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const startXRef = useRef(0);
  const maxRef = useRef(max);
  const disabledRef = useRef(disabled);
  const onChangeRef = useRef(onChange);

  trackWidthRef.current = trackWidth;
  maxRef.current = max;
  disabledRef.current = disabled;
  onChangeRef.current = onChange;

  const updateFromX = useCallback((x: number) => {
    const width = trackWidthRef.current;
    if (width <= 0 || disabledRef.current) return;
    const clampedX = Math.max(0, Math.min(x, width));
    const ratio = clampedX / width;
    onChangeRef.current(Math.round(ratio * maxRef.current));
  }, []);

  const sliderResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: () => !disabledRef.current,
      onPanResponderGrant: (evt) => {
        startXRef.current = evt.nativeEvent.locationX;
        updateFromX(startXRef.current);
      },
      onPanResponderMove: (_evt, gestureState) => {
        updateFromX(startXRef.current + gestureState.dx);
      },
    }),
  ).current;

  const fillPercent =
    max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  return (
    <View style={{ opacity: disabled ? 0.4 : 1 }}>
      <View className="flex-row items-center justify-between mb-1">
        <Typography className="text-zinc-300 text-xs font-semibold">
          {label}
        </Typography>
        <Typography className="text-amber-400 text-xs font-mono font-bold">
          {displayText}
        </Typography>
      </View>
      <View
        className="h-7 justify-center"
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        {...sliderResponder.panHandlers}
      >
        <View className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
          <View
            style={{ width: `${fillPercent}%`, backgroundColor: "#f59e0b" }}
            className="h-full rounded-full"
          />
        </View>
        <View
          style={{ left: `${fillPercent}%` }}
          className="absolute w-4 h-4 -ml-2 rounded-full bg-amber-400 border border-amber-100 shadow-sm top-1.5"
        />
      </View>
    </View>
  );
};
