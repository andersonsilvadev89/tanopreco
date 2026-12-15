import React, { memo, useCallback, useMemo } from "react";
import { StyleProp, ViewStyle } from "react-native";
import { ProductCardBase, ProductCardData } from "./ProductCardBase";

export interface ProdutoComEmpresa extends ProductCardData {
  preco: string;
  palavrasChave?: string;
  empresaId: string;
  nomeEmpresa: string;
  verificado?: boolean;
  enquantoDurarEstoque?: boolean;
  destaque?: boolean;
  categoria?: string;
  isAd?: boolean;
  unlike?: number;
  like?: number;
}

interface EmpresaData {
  nomeEmpresa: string;
  latitude?: number;
  longitude?: number;
  instagram?: string;
  telefone?: string;
  verificado?: boolean;
}

interface ProdutoCardProps {
  produto: ProdutoComEmpresa;
  empresaInfo: EmpresaData;
  userLocation: { latitude: number; longitude: number } | null;
  deviceId: string | null;
  votarProduto: (produtoId: string, tipo: "like" | "unlike") => Promise<void>;
  handleVerNoMapa: (produto: ProdutoComEmpresa) => void;
  openInstagramProfile: (username: string | undefined) => Promise<void>;
  openWhatsApp: (telefone: string | undefined) => void;
  onImagePress: (produto: ProdutoComEmpresa) => void;
  cardStyle?: StyleProp<ViewStyle>;
}

const ProdutoCardComponent: React.FC<ProdutoCardProps> = ({
  produto,
  empresaInfo,
  userLocation,
  onImagePress,
  cardStyle,
}) => {
  const abrirDetalhes = useCallback(() => {
    onImagePress(produto);
  }, [onImagePress, produto]);

  const produtoEnriquecido = useMemo(
    () => ({
      ...produto,
      nomeEmpresa: empresaInfo.nomeEmpresa || produto.nomeEmpresa,
      verificado: empresaInfo.verificado === true,
    }),
    [produto, empresaInfo.nomeEmpresa, empresaInfo.verificado]
  );

  return (
    <ProductCardBase
      produto={produtoEnriquecido}
      userLocation={userLocation}
      onCardPress={abrirDetalhes}
      onImagePress={abrirDetalhes}
      cardStyle={cardStyle}
    />
  );
};

function saoPropsIguais(prev: ProdutoCardProps, next: ProdutoCardProps): boolean {
  return (
    prev.produto === next.produto &&
    prev.empresaInfo === next.empresaInfo &&
    prev.cardStyle === next.cardStyle &&
    prev.onImagePress === next.onImagePress &&
    prev.userLocation?.latitude === next.userLocation?.latitude &&
    prev.userLocation?.longitude === next.userLocation?.longitude
  );
}

export const ProdutoCard = memo(ProdutoCardComponent, saoPropsIguais);