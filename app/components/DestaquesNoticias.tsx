import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { BRAND_COLORS } from "@/constants/BrandColors";
import { ProductCardBase } from "./ProductCardBase";
import AdCard from "./AdCard";
import AdCardLargo from "./AdCardLargo";
import { VerMaisAutoButton } from "./VerMaisAutoButton";
import { HomeVirtualizedListItem } from "./HomeVirtualizedList";

const CARD_WIDTH = 175;
const PRODUTOS_POR_ADCARD = 3;
const DESTAQUES_VERTICAIS_INICIAIS = 4;
const DESTAQUES_VERTICAIS_POR_CARREGAMENTO = 4;

type ProdutoDestaqueVerticalItem =
  | { type: "products"; id: string; items: ProdutoDestaque[] }
  | { type: "ad"; id: string };

interface ProdutoDestaque {
  id: string;
  descricao: string;
  preco: string;
  imagemUrl?: string;
  nomeEmpresa: string;
  verificado?: boolean;
  categoria?: string;
  latitudeEmpresa?: number;
  longitudeEmpresa?: number;
  latitudeProduto?: number;
  longitudeProduto?: number;
  localizacaoDiferente?: boolean;
  dataFinalOferta?: string;
  enquantoDurarEstoque?: boolean;
  instagram?: string;
  telefone?: string;
}

interface DestaquesNoticiasProps {
  produtos: ProdutoDestaque[];
  onProdutoPress: (produto: ProdutoDestaque) => void;
  userLocation: { latitude: number; longitude: number } | null;
  onStickyHeaderChange?: (header: React.ReactNode | null) => void;
  onStickyHeaderPosition?: (headerY: number, sectionBottomY: number) => void;
  stickyLayoutVersion?: string | number;
  scrollTick?: number;
  onVirtualizedItemsChange?: (items: HomeVirtualizedListItem[]) => void;
}

function DestaquesNoticiasComponent({
  produtos,
  onProdutoPress,
  userLocation,
  onStickyHeaderChange,
  onStickyHeaderPosition,
  stickyLayoutVersion,
  scrollTick = 0,
  onVirtualizedItemsChange,
}: DestaquesNoticiasProps) {
  const [modoVisualizacao, setModoVisualizacao] = useState<"horizontal" | "vertical">(
    "horizontal"
  );
  const [quantidadeVerticalVisivel, setQuantidadeVerticalVisivel] = useState(
    DESTAQUES_VERTICAIS_INICIAIS
  );
  const sectionRef = useRef<View>(null);
  const headerRef = useRef<View>(null);
  const sectionHeightRef = useRef(0);
  const autoExpansionCountRef = useRef(0);

  const produtosLimitados = produtos;

  const assinaturaProdutos = useMemo(
    () => produtosLimitados.map((p) => p.id).join(","),
    [produtosLimitados]
  );

  useEffect(() => {
    setModoVisualizacao("horizontal");
    setQuantidadeVerticalVisivel(DESTAQUES_VERTICAIS_INICIAIS);
  }, [assinaturaProdutos, stickyLayoutVersion]);

  useEffect(() => {
    if (modoVisualizacao === "vertical") {
      setQuantidadeVerticalVisivel(DESTAQUES_VERTICAIS_INICIAIS);
    }
  }, [modoVisualizacao]);

  const produtosVerticaisVisiveis = useMemo(
    () => produtosLimitados.slice(0, quantidadeVerticalVisivel),
    [produtosLimitados, quantidadeVerticalVisivel]
  );

  const restantesVerticais = Math.max(0, produtosLimitados.length - quantidadeVerticalVisivel);

  const carregarMaisDestaquesVerticais = useCallback(() => {
    setQuantidadeVerticalVisivel((quantidadeAtual) =>
      Math.min(quantidadeAtual + DESTAQUES_VERTICAIS_POR_CARREGAMENTO, produtosLimitados.length)
    );
  }, [produtosLimitados.length]);

  const produtosVerticais = useMemo(() => {
    const linhas: ProdutoDestaqueVerticalItem[] = [];

    for (let inicio = 0; inicio < produtosVerticaisVisiveis.length; inicio += 4) {
      const bloco = produtosVerticaisVisiveis.slice(inicio, inicio + 4);
      linhas.push({
        type: "products",
        id: `products-${bloco[0].id}`,
        items: bloco.slice(0, 2),
      });

      if (bloco.length > 2) {
        linhas.push({
          type: "products",
          id: `products-${bloco[2].id}`,
          items: bloco.slice(2, 4),
        });
      }

      if (inicio + 4 < produtosLimitados.length) {
        linhas.push({ type: "ad", id: `ad-${bloco[bloco.length - 1].id}` });
      }
    }

    return linhas;
  }, [produtosLimitados.length, produtosVerticaisVisiveis]);

  const renderProdutoCard = useCallback(
    (produto: ProdutoDestaque, vertical = false) => (
      <ProductCardBase
        produto={produto}
        userLocation={userLocation}
        onCardPress={() => onProdutoPress(produto)}
        cardStyle={[styles.noticia, vertical && styles.noticiaVertical]}
        topTag={
          <View style={styles.seloDestaque}>
            <Feather name="star" size={10} color={BRAND_COLORS.white} />
            <Text style={styles.seloDestaqueTexto}>Destaque</Text>
          </View>
        }
      />
    ),
    [onProdutoPress, userLocation]
  );

  const medirPosicaoHeader = useCallback(() => {
    if (modoVisualizacao !== "vertical" || !onStickyHeaderPosition) return;

    requestAnimationFrame(() => {
      headerRef.current?.measureInWindow((_x, headerY) => {
        sectionRef.current?.measureInWindow((_x, sectionY) => {
          onStickyHeaderPosition(headerY, sectionY + sectionHeightRef.current);
        });
      });
    });
  }, [modoVisualizacao, onStickyHeaderPosition]);

  const renderHeaderRow = useCallback(
    (sticky = false) => (
      <View
        ref={sticky ? undefined : headerRef}
        onLayout={sticky ? undefined : medirPosicaoHeader}
        style={[styles.headerRow, sticky && styles.stickyHeaderRow]}
      >
        <TouchableOpacity
          style={styles.headerContent}
          onPress={() =>
            setModoVisualizacao((modoAtual) =>
              modoAtual === "horizontal" ? "vertical" : "horizontal"
            )
          }
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Alternar para visualização ${
            modoVisualizacao === "horizontal" ? "vertical" : "horizontal"
          }`}
        >
          <View style={styles.titleWrapper}>
            <Feather name="star" size={16} color={BRAND_COLORS.primaryDark} />
            <Text style={styles.sectionTitle} numberOfLines={1}>
              Confira nossas melhores ofertas!
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Text style={styles.countBadge}>{produtos.length} itens</Text>
            <View style={styles.viewModeIcon}>
              <Feather
                name={modoVisualizacao === "horizontal" ? "arrow-down" : "arrow-right"}
                size={16}
                color={BRAND_COLORS.primaryDark}
              />
            </View>
          </View>
        </TouchableOpacity>
      </View>
    ),
    [medirPosicaoHeader, modoVisualizacao, produtos.length]
  );

  const virtualizedScrollTick = onVirtualizedItemsChange ? undefined : scrollTick;
  const virtualizedItems = useMemo<HomeVirtualizedListItem[]>(() => {
    if (produtosLimitados.length === 0) return [];

    const vertical = modoVisualizacao === "vertical";
    const items: HomeVirtualizedListItem[] = [
      {
        key: "destaques-header",
        sectionHeader: true,
        stickyHeader: vertical ? renderHeaderRow(true) : null,
        element: <View style={styles.virtualSectionStart}>{renderHeaderRow()}</View>,
      },
    ];

    if (!vertical) {
      items.push({
        key: "destaques-horizontal",
        element: (
          <View style={styles.virtualSectionEnd}>
            <FlatList
              data={produtosLimitados}
              keyExtractor={(produto) => produto.id}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.listContent}
              renderItem={({ item: produto, index }) => (
                <React.Fragment key={produto.id}>
                  {renderProdutoCard(produto)}
                  {(index + 1) % PRODUTOS_POR_ADCARD === 0 && <AdCard />}
                </React.Fragment>
              )}
              initialNumToRender={4}
              maxToRenderPerBatch={4}
              windowSize={3}
              removeClippedSubviews
            />
          </View>
        ),
      });
      return items;
    }

    for (const item of produtosVerticais) {
      items.push({
        key: `destaques-${item.id}`,
        element: (
          <View style={styles.virtualRow}>
            {item.type === "ad" ? (
              <AdCardLargo />
            ) : (
              <View style={styles.verticalProductRow}>
                {item.items.map((produto) => (
                  <React.Fragment key={produto.id}>
                    {renderProdutoCard(produto, true)}
                  </React.Fragment>
                ))}
                {item.items.length === 1 && <View style={styles.verticalCardSpacer} />}
              </View>
            )}
          </View>
        ),
      });
    }

    items.push({
      key: "destaques-load-more",
      element: (
        <View style={[styles.verMaisWrapper, styles.virtualSectionEnd]}>
          <VerMaisAutoButton
            restantes={restantesVerticais}
            loteSize={DESTAQUES_VERTICAIS_POR_CARREGAMENTO}
            onLoadMore={carregarMaisDestaquesVerticais}
            resetKey={`${assinaturaProdutos}:${modoVisualizacao}`}
            scrollTick={virtualizedScrollTick}
            autoExpansionCountRef={autoExpansionCountRef}
          />
        </View>
      ),
    });

    return items;
  }, [
    carregarMaisDestaquesVerticais,
    modoVisualizacao,
    produtosLimitados,
    produtosVerticais,
    renderHeaderRow,
    renderProdutoCard,
    restantesVerticais,
    virtualizedScrollTick,
    assinaturaProdutos,
  ]);

  useEffect(() => {
    onVirtualizedItemsChange?.(virtualizedItems);
  }, [onVirtualizedItemsChange, virtualizedItems]);

  const handleSectionLayout = (event: LayoutChangeEvent) => {
    sectionHeightRef.current = event.nativeEvent.layout.height;
    medirPosicaoHeader();
  };

  useEffect(() => {
    if (produtosLimitados.length === 0 || modoVisualizacao !== "vertical") {
      onStickyHeaderChange?.(null);
      return;
    }

    onStickyHeaderChange?.(renderHeaderRow(true));
    medirPosicaoHeader();
  }, [
    medirPosicaoHeader,
    modoVisualizacao,
    onStickyHeaderChange,
    produtosLimitados.length,
    produtosVerticaisVisiveis.length,
    renderHeaderRow,
    stickyLayoutVersion,
  ]);

  useEffect(
    () => () => {
      onStickyHeaderChange?.(null);
    },
    [onStickyHeaderChange]
  );

  if (onVirtualizedItemsChange) {
    return null;
  }

  if (produtosLimitados.length === 0) {
    return null;
  }

  return (
    <View ref={sectionRef} style={styles.container} onLayout={handleSectionLayout}>
      {renderHeaderRow()}

      {modoVisualizacao === "horizontal" ? (
        <FlatList
          data={produtosLimitados}
          keyExtractor={(produto) => produto.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          renderItem={({ item: produto, index }) => (
            <React.Fragment key={produto.id}>
              {renderProdutoCard(produto)}
              {(index + 1) % PRODUTOS_POR_ADCARD === 0 && <AdCard />}
            </React.Fragment>
          )}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={3}
          removeClippedSubviews
        />
      ) : (
        <View>
          <View style={styles.verticalListContent}>
            {produtosVerticais.map((item) =>
              item.type === "ad" ? (
                <AdCardLargo key={item.id} />
              ) : (
                <View key={item.id} style={styles.verticalProductRow}>
                  {item.items.map((produto) => (
                    <React.Fragment key={produto.id}>{renderProdutoCard(produto, true)}</React.Fragment>
                  ))}
                  {item.items.length === 1 && <View style={styles.verticalCardSpacer} />}
                </View>
              )
            )}
          </View>

          <View style={styles.verMaisWrapper}>
            <VerMaisAutoButton
              restantes={restantesVerticais}
              loteSize={DESTAQUES_VERTICAIS_POR_CARREGAMENTO}
              onLoadMore={carregarMaisDestaquesVerticais}
              resetKey={`${assinaturaProdutos}:${modoVisualizacao}`}
              scrollTick={scrollTick}
              autoExpansionCountRef={autoExpansionCountRef}
            />
          </View>
        </View>
      )}
    </View>
  );
}

export const DestaquesNoticias = memo(DestaquesNoticiasComponent);

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    marginBottom: 8,
  },
  headerRow: {
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  stickyHeaderRow: {
    marginBottom: 0,
    paddingVertical: 8,
    backgroundColor: BRAND_COLORS.surfaceSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BRAND_COLORS.border,
  },
  headerContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  titleWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
    flexShrink: 1,
  },
  sectionTitle: {
    color: "#063494",
    fontSize: 16,
    fontWeight: "800",
    flexShrink: 1,
  },
  countBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: BRAND_COLORS.primaryDark,
    backgroundColor: "rgba(10, 79, 203, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  viewModeIcon: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: BRAND_COLORS.border,
    backgroundColor: BRAND_COLORS.surface,
  },
  listContent: {
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  verticalListContent: {
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  virtualSectionStart: {
    marginTop: 18,
  },
  virtualSectionEnd: {
    marginBottom: 8,
  },
  virtualRow: {
    paddingHorizontal: 4,
  },
  verticalProductRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  noticiaVertical: {
    width: 0,
    flex: 1,
    marginRight: 0,
  },
  verticalCardSpacer: {
    flex: 1,
  },
  verMaisWrapper: {
    paddingHorizontal: 4,
  },
  noticia: {
    width: CARD_WIDTH,
    backgroundColor: BRAND_COLORS.surface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.primary,
    padding: 10,
    marginHorizontal: 0,
    marginRight: 10,
    marginBottom: 0,
  },
  seloDestaque: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: BRAND_COLORS.primary,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  seloDestaqueTexto: {
    color: BRAND_COLORS.white,
    fontSize: 10,
    fontWeight: "800",
  },
});