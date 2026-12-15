import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  FlatList,
  LayoutChangeEvent,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { ProdutoCard } from "./ProdutoCard";
import AdCard from "./AdCard";
import AdCardLargo from "./AdCardLargo";
import { VerMaisAutoButton } from "./VerMaisAutoButton";
import { BRAND_COLORS } from "@/constants/BrandColors";
import { HomeVirtualizedListItem } from "./HomeVirtualizedList";

const { width } = Dimensions.get("window");

const CARD_MARGIN = 12;
const CARD_WIDTH = (width - CARD_MARGIN * 3) / 2;
const HORIZONTAL_CARD_WIDTH = 175;

const PRODUTOS_INICIAIS = 4;
const PRODUTOS_POR_CARREGAMENTO = 4;
const PRODUTOS_POR_ADCARD_LARGO = 4;
const PRODUTOS_POR_ADCARD_HORIZONTAL = 3;

export interface ProdutoComEmpresa {
  id: string;
  descricao: string;
  preco: string;
  imagemUrl?: string;
  palavrasChave?: string;
  empresaId: string;
  nomeEmpresa: string;
  verificado?: boolean;
  latitudeEmpresa?: number;
  longitudeEmpresa?: number;
  latitudeProduto?: number;
  longitudeProduto?: number;
  localizacaoDiferente?: boolean;
  dataFinalOferta?: string;
  enquantoDurarEstoque?: boolean;
  destaque?: boolean;
  categoria?: string;
  isAd?: boolean;
  unlike?: number;
  like?: number;
  ordemAleatoria?: number;
}

export interface EmpresaData {
  nomeEmpresa: string;
  latitude?: number;
  longitude?: number;
  instagram?: string;
  telefone?: string;
  verificado?: boolean;
  imagem?: string;
}

interface ProdutosParceirosSectionProps {
  produtos: ProdutoComEmpresa[];
  empresas: { [key: string]: EmpresaData };
  termoBusca: string;
  categoriaSelecionada: string | null;
  ordenarPorPreco: boolean;
  userLocation: { latitude: number; longitude: number } | null;
  deviceId: string | null;
  onVotarProduto: (produtoId: string, tipo: "like" | "unlike") => Promise<void>;
  onVerNoMapa: (produto: ProdutoComEmpresa) => void;
  onOpenInstagram: (username: string | undefined) => Promise<void>;
  onOpenWhatsApp: (telefone: string | undefined, mensagem?: string) => void;
  onImagePress: (produto: ProdutoComEmpresa) => void;
  onLayoutVersionChange?: (version: string) => void;
  onStickyHeaderChange?: (header: React.ReactNode | null) => void;
  onStickyHeaderPosition?: (headerY: number, sectionBottomY: number) => void;
  stickyLayoutVersion?: string | number;
  scrollTick?: number;
  onVirtualizedItemsChange?: (items: HomeVirtualizedListItem[]) => void;
}

export function ProdutosParceirosSection({
  produtos,
  empresas,
  termoBusca,
  categoriaSelecionada,
  ordenarPorPreco,
  userLocation,
  deviceId,
  onVotarProduto,
  onVerNoMapa,
  onOpenInstagram,
  onOpenWhatsApp,
  onImagePress,
  onLayoutVersionChange,
  onStickyHeaderChange,
  onStickyHeaderPosition,
  stickyLayoutVersion,
  scrollTick = 0,
  onVirtualizedItemsChange,
}: ProdutosParceirosSectionProps) {
  const [modoVisualizacao, setModoVisualizacao] = useState<"horizontal" | "vertical">(
    "horizontal"
  );
  const [quantidadeProdutosVisiveis, setQuantidadeProdutosVisiveis] = useState(PRODUTOS_INICIAIS);

  const sectionRef = useRef<View>(null);
  const headerRef = useRef<View>(null);
  const sectionHeightRef = useRef(0);
  const autoExpansionCountRef = useRef(0);

  const produtosLimitados = produtos;

  useEffect(() => {
    setModoVisualizacao("horizontal");
    setQuantidadeProdutosVisiveis(PRODUTOS_INICIAIS);
  }, [termoBusca, categoriaSelecionada, ordenarPorPreco, stickyLayoutVersion]);

  useEffect(() => {
    if (modoVisualizacao === "vertical") {
      setQuantidadeProdutosVisiveis(PRODUTOS_INICIAIS);
    }
  }, [modoVisualizacao]);

  const tituloDaLista = useMemo(() => {
    if (
      (termoBusca.length >= 3 && categoriaSelecionada) ||
      (!(termoBusca.length >= 3) && categoriaSelecionada)
    ) {
      return `Resultados da busca (${categoriaSelecionada})`;
    }
    if (termoBusca.length >= 3 && categoriaSelecionada === null) {
      return "Resultados da busca";
    }
    return "Veja todos os nossos produtos!";
  }, [termoBusca, categoriaSelecionada]);

  const produtosVisiveis = useMemo(
    () => produtosLimitados.slice(0, quantidadeProdutosVisiveis),
    [produtosLimitados, quantidadeProdutosVisiveis]
  );

  const linhasGradeProdutos = useMemo(() => {
    const linhas: { key: string; produtos: ProdutoComEmpresa[]; isAd?: boolean }[] = [];
    let parAtual: ProdutoComEmpresa[] = [];

    const flushPar = () => {
      if (parAtual.length === 0) return;
      linhas.push({ key: `linha_${parAtual[0].id}`, produtos: [...parAtual] });
      parAtual = [];
    };

    produtosVisiveis.forEach((produto, index) => {
      parAtual.push(produto);
      if (parAtual.length === 2) flushPar();

      if ((index + 1) % PRODUTOS_POR_ADCARD_LARGO === 0) {
        flushPar();
        linhas.push({ key: `ad_${produto.id}`, produtos: [], isAd: true });
      }
    });

    flushPar();
    return linhas;
  }, [produtosVisiveis]);

  useEffect(() => {
    onLayoutVersionChange?.(`${modoVisualizacao}:${linhasGradeProdutos.length}`);
  }, [modoVisualizacao, linhasGradeProdutos.length, onLayoutVersionChange]);

  const restantesProdutos = Math.max(0, produtosLimitados.length - quantidadeProdutosVisiveis);

  const carregarMaisProdutos = useCallback(() => {
    setQuantidadeProdutosVisiveis((quantidadeAtual) =>
      Math.min(quantidadeAtual + PRODUTOS_POR_CARREGAMENTO, produtosLimitados.length)
    );
  }, [produtosLimitados.length]);

  const renderProduto = useCallback(
    (item: ProdutoComEmpresa, horizontal = false) => {
      const emp = empresas[item.empresaId];
      if (!emp) return null;

      return (
        <ProdutoCard
          produto={item}
          empresaInfo={emp}
          userLocation={userLocation}
          deviceId={deviceId ?? null}
          votarProduto={onVotarProduto}
          handleVerNoMapa={onVerNoMapa}
          openInstagramProfile={onOpenInstagram}
          openWhatsApp={onOpenWhatsApp}
          onImagePress={onImagePress}
          cardStyle={horizontal ? styles.produtoCardHorizontal : styles.produtoCardGrade}
        />
      );
    },
    [
      empresas,
      userLocation,
      deviceId,
      onVotarProduto,
      onVerNoMapa,
      onOpenInstagram,
      onOpenWhatsApp,
      onImagePress,
    ]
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
            <Feather name="shopping-bag" size={16} color={BRAND_COLORS.primaryDark} />
            <Text style={styles.sectionTitle} numberOfLines={1}>
              {tituloDaLista}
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
    [medirPosicaoHeader, modoVisualizacao, produtos.length, tituloDaLista]
  );

  const virtualizedScrollTick = onVirtualizedItemsChange ? undefined : scrollTick;
  const virtualizedItems = useMemo<HomeVirtualizedListItem[]>(() => {
    const vertical = modoVisualizacao === "vertical";
    const hasProducts = produtosLimitados.length > 0;
    const items: HomeVirtualizedListItem[] = [
      {
        key: "parceiros-header",
        sectionHeader: true,
        stickyHeader: vertical && hasProducts ? renderHeaderRow(true) : null,
        element: (
          <View style={styles.virtualSectionStart}>
            {renderHeaderRow()}
          </View>
        ),
      },
    ];

    if (!hasProducts) {
      items.push({
        key: "parceiros-empty",
        element: (
          <View style={[styles.mensagemNenhumResultadoContainer, styles.virtualSectionEnd]}>
            <Text style={styles.mensagemNenhumResultado}>
              Nenhum produto cadastrado diretamente por lojas parceiras.
            </Text>
          </View>
        ),
      });
      return items;
    }

    if (!vertical) {
      items.push({
        key: "parceiros-horizontal",
        element: (
          <View style={styles.virtualSectionEnd}>
            <FlatList
              data={produtosLimitados}
              keyExtractor={(produto) => produto.id}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalListContent}
              initialNumToRender={4}
              maxToRenderPerBatch={4}
              windowSize={3}
              removeClippedSubviews
              renderItem={({ item: produto, index }) => (
                <React.Fragment key={produto.id}>
                  {renderProduto(produto, true)}
                  {(index + 1) % PRODUTOS_POR_ADCARD_HORIZONTAL === 0 && <AdCard />}
                </React.Fragment>
              )}
            />
          </View>
        ),
      });
      return items;
    }

    for (const item of linhasGradeProdutos) {
      items.push({
        key: `parceiros-${item.key}`,
        element: (
          <View style={styles.virtualRow}>
            {item.isAd ? (
              <AdCardLargo />
            ) : (
              <View style={styles.linhaGradeProdutos}>
                {item.produtos.map((produto) => (
                  <View key={produto.id} style={styles.celulaGradeProduto}>
                    {renderProduto(produto, false)}
                  </View>
                ))}
              </View>
            )}
          </View>
        ),
      });
    }

    items.push({
      key: "parceiros-load-more",
      element: (
        <View style={styles.virtualSectionEnd}>
          <VerMaisAutoButton
            restantes={restantesProdutos}
            loteSize={PRODUTOS_POR_CARREGAMENTO}
            onLoadMore={carregarMaisProdutos}
            resetKey={`${termoBusca}:${categoriaSelecionada}:${ordenarPorPreco}:${modoVisualizacao}`}
            scrollTick={virtualizedScrollTick}
            autoExpansionCountRef={autoExpansionCountRef}
          />
        </View>
      ),
    });

    return items;
  }, [
    carregarMaisProdutos,
    categoriaSelecionada,
    linhasGradeProdutos,
    modoVisualizacao,
    ordenarPorPreco,
    produtosLimitados,
    renderHeaderRow,
    renderProduto,
    restantesProdutos,
    virtualizedScrollTick,
    termoBusca,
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
    linhasGradeProdutos.length,
    medirPosicaoHeader,
    modoVisualizacao,
    onStickyHeaderChange,
    produtosLimitados.length,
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

  return (
    <View ref={sectionRef} style={styles.sectionContainer} onLayout={handleSectionLayout}>
      {renderHeaderRow()}

      {produtosLimitados.length === 0 ? (
        <View>
          <Text style={styles.mensagemNenhumResultado}>
            Nenhum produto cadastrado diretamente por lojas parceiras.
          </Text>
        </View>
      ) : modoVisualizacao === "horizontal" ? (
        <FlatList
          data={produtosLimitados}
          keyExtractor={(produto) => produto.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalListContent}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={3}
          removeClippedSubviews
          renderItem={({ item: produto, index }) => (
            <React.Fragment key={produto.id}>
              {renderProduto(produto, true)}
              {(index + 1) % PRODUTOS_POR_ADCARD_HORIZONTAL === 0 && <AdCard />}
            </React.Fragment>
          )}
        />
      ) : (
        <>
          {linhasGradeProdutos.map((item) => {
            if (item.isAd) {
              return <AdCardLargo key={item.key} />;
            }

            return (
              <View key={item.key} style={styles.linhaGradeProdutos}>
                {item.produtos.map((produto) => (
                  <View key={produto.id} style={styles.celulaGradeProduto}>
                    {renderProduto(produto, false)}
                  </View>
                ))}
              </View>
            );
          })}

          <VerMaisAutoButton
            restantes={restantesProdutos}
            loteSize={PRODUTOS_POR_CARREGAMENTO}
            onLoadMore={carregarMaisProdutos}
            resetKey={`${termoBusca}:${categoriaSelecionada}:${ordenarPorPreco}:${modoVisualizacao}`}
            scrollTick={scrollTick}
            autoExpansionCountRef={autoExpansionCountRef}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionContainer: {
    width: "100%",
    marginTop: 18,
    marginBottom: 8,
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
  mensagemNenhumResultadoContainer: {
    width: "100%",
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
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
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
  horizontalListContent: {
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  produtoCardHorizontal: {
    width: HORIZONTAL_CARD_WIDTH,
    marginHorizontal: 0,
    marginRight: 10,
    marginBottom: 0,
  },
  linhaGradeProdutos: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  celulaGradeProduto: {
    width: CARD_WIDTH,
  },
  produtoCardGrade: {
    width: "100%",
    marginHorizontal: 0,
    marginBottom: 0,
  },
  mensagemNenhumResultado: {
    textAlign: "center",
    marginTop: 20,
    fontStyle: "italic",
    color: BRAND_COLORS.textMuted,
    fontSize: 15,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignSelf: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
});