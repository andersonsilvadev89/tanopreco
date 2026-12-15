import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { BRAND_COLORS } from "@/constants/BrandColors";
import { HomeScrollTickContext } from "./HomeVirtualizedList";

type ExpansionCountRef = { current: number };

const AUTO_EXPAND_DELAY_MS = 1000;
const MAX_AUTO_EXPANSIONS = 3;

interface VerMaisAutoButtonProps {
  restantes: number;
  loteSize: number;
  onLoadMore: () => void;
  resetKey?: string;
  scrollTick?: number;
  autoExpansionCountRef?: ExpansionCountRef;
}

export function VerMaisAutoButton({
  restantes,
  loteSize,
  onLoadMore,
  resetKey,
  scrollTick,
  autoExpansionCountRef,
}: VerMaisAutoButtonProps) {
  const contextScrollTick = useContext(HomeScrollTickContext);
  const currentScrollTick = scrollTick ?? contextScrollTick;
  const [isVisibleOnScreen, setIsVisibleOnScreen] = useState(false);
  const [autoExpansionsCount, setAutoExpansionsCount] = useState(
    () => autoExpansionCountRef?.current ?? 0
  );
  const containerRef = useRef<View>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (autoExpansionCountRef) {
      autoExpansionCountRef.current = 0;
    }
    setAutoExpansionsCount(0);
    setIsVisibleOnScreen(false);
  }, [autoExpansionCountRef, resetKey]);

  const verificarVisibilidade = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      containerRef.current?.measureInWindow((_x, y, _width, height) => {
        if (height <= 0) return;
        const windowHeight = Dimensions.get("window").height;
        const visivel = y + height > 0 && y < windowHeight - 24;
        setIsVisibleOnScreen((prev) => (prev === visivel ? prev : visivel));
      });
    });
  }, []);

  useEffect(() => {
    verificarVisibilidade();
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [restantes, currentScrollTick, verificarVisibilidade]);

  const podeAutoExpandir = isVisibleOnScreen && autoExpansionsCount < MAX_AUTO_EXPANSIONS;

  useEffect(() => {
    if (!podeAutoExpandir) return;

    const timer = setTimeout(() => {
      setAutoExpansionsCount((count) => {
        const nextCount = count + 1;
        if (autoExpansionCountRef) {
          autoExpansionCountRef.current = nextCount;
        }
        return nextCount;
      });
      onLoadMore();
    }, AUTO_EXPAND_DELAY_MS);

    return () => clearTimeout(timer);
  }, [autoExpansionCountRef, podeAutoExpandir, restantes, onLoadMore]);

  if (restantes <= 0) return null;

  const proximoLote = Math.min(loteSize, restantes);

  return (
    <View ref={containerRef} onLayout={verificarVisibilidade} style={styles.wrapper}>
      <TouchableOpacity
        style={[styles.button, podeAutoExpandir && styles.buttonAutoPending]}
        onPress={onLoadMore}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`Ver mais ${proximoLote} itens`}
      >
        <View style={styles.contentRow}>
          <Text style={styles.primaryText}>
            Ver mais {proximoLote} {proximoLote === 1 ? "item" : "itens"}
          </Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>+{restantes}</Text>
          </View>
          <Feather name="chevron-down" size={16} color={BRAND_COLORS.primaryDark} />
        </View>

        {podeAutoExpandir && (
          <View style={styles.autoHintRow}>
            <ActivityIndicator size={10} color={BRAND_COLORS.primary} />
            <Text style={styles.autoHintText}>Expandindo automaticamente...</Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 6,
    marginBottom: 10,
    alignItems: "center",
  },
  button: {
    width: "100%",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: BRAND_COLORS.surface,
    borderWidth: 1,
    borderColor: BRAND_COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  buttonAutoPending: {
    borderColor: "rgba(10, 79, 203, 0.35)",
    backgroundColor: "#F5F9FF",
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryText: {
    color: BRAND_COLORS.primaryDark,
    fontSize: 13,
    fontWeight: "700",
  },
  badge: {
    backgroundColor: "rgba(10, 79, 203, 0.1)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeText: {
    color: BRAND_COLORS.primaryDark,
    fontSize: 11,
    fontWeight: "800",
  },
  autoHintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  autoHintText: {
    fontSize: 10,
    color: BRAND_COLORS.textMuted,
    fontWeight: "600",
  },
});