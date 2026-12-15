import React, { useMemo } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { BRAND_COLORS } from "@/constants/BrandColors";
import { EmpresaCard } from "./EmpresaCard";

interface EmpresaResumida {
  nomeEmpresa?: string;
  imagem?: string;
  verificado?: boolean;
}

interface EmpresasDestaqueProps {
  empresas: { [key: string]: EmpresaResumida };
  onEmpresaPress: (empresaId: string) => void;
}

export function EmpresasDestaque({ empresas, onEmpresaPress }: EmpresasDestaqueProps) {
  const listaEmpresas = useMemo(() => {
    return Object.entries(empresas)
      .filter(([, dados]) => !!dados?.nomeEmpresa)
      .map(([id, dados]) => ({
        id,
        nomeEmpresa: dados.nomeEmpresa!,
        imagem: dados.imagem,
        verificado: dados.verificado === true,
      }))
      .sort((a, b) => a.nomeEmpresa.localeCompare(b.nomeEmpresa));
  }, [empresas]);

  if (!listaEmpresas.length) return null;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrapper}>
          <Feather name="briefcase" size={16} color={BRAND_COLORS.primaryDark} />
          <Text style={styles.sectionTitle} numberOfLines={1}>
            Empresas parceiras
          </Text>
        </View>
      </View>
      <FlatList
        data={listaEmpresas}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <EmpresaCard empresa={item} onPress={onEmpresaPress} />}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listaContent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 30, marginBottom: 6 },
  headerRow: {
    marginBottom: 10,
    paddingHorizontal: 4,
    width: "100%",
  },
  titleWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    width: "100%",
  },
  sectionTitle: {
    color: "#063494",
    fontSize: 16,
    fontWeight: "800",
    flexShrink: 1,
  },
  listaContent: { paddingHorizontal: 12 },
});
