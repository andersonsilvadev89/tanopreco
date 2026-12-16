import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Image,
  LayoutChangeEvent,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { ref, onValue } from "firebase/database";
import { database } from "../../firebaseConfig";
import { BRAND_COLORS } from "@/constants/BrandColors";
import AdCard from "./AdCard";
import AdCardLargo from "./AdCardLargo";
import { ProductDetailsModal } from "./ProductDetailsModal";
import { VerMaisAutoButton } from "./VerMaisAutoButton";
import { HomeVirtualizedListItem } from "./HomeVirtualizedList";

const PRODUTOS_POR_ADCARD = 3;
const OFERTAS_VERTICAIS_INICIAIS = 4;
const OFERTAS_VERTICAIS_POR_CARREGAMENTO = 4;
const WHATSAPP_ATENDIMENTO = "5588981026505";

type OfertaWebVerticalItem =
  | { type: "products"; id: string; items: OfertaWeb[] }
  | { type: "ad"; id: string };

export interface UnidadeLoja {
  nome: string;
  latitude: number;
  longitude: number;
}

export interface OfertaWeb {
  id: string;
  lojaId: string;
  descricao: string;
  preco: string;
  imagemUrl?: string;
  nomeLoja: string;
  cidade?: string;
  categoria?: string;
  urlProduto: string;
  atualizadoEm?: string;
}

interface OfertasWebSectionProps {
  termoBusca: string;
  categoriaSelecionada?: string | null;
  userLocation: { latitude: number; longitude: number } | null;
  ordenarPorPreco: boolean;
  ordenacaoManual: boolean;
  onOpenWhatsApp: (telefone: string | undefined, mensagem?: string) => void;
  onVerNoMapa?: (local: { latitude: number; longitude: number; nome: string }) => void;
  onReivindicarLoja?: (nomeLoja: string) => void;
  onStickyHeaderChange?: (header: React.ReactNode | null) => void;
  onStickyHeaderPosition?: (headerY: number, sectionBottomY: number) => void;
  stickyLayoutVersion?: string | number;
  scrollTick?: number;
  onVirtualizedItemsChange?: (items: HomeVirtualizedListItem[]) => void;
}

function normalizarTexto(texto: unknown) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function escapeRegExp(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function correspondePalavraChave(descNorm: string, palavraRaw: string): boolean {
  const palavraLimpa = palavraRaw.trim();
  if (!palavraLimpa) return false;

  const escapada = escapeRegExp(palavraLimpa);

  if (palavraLimpa.length <= 3 || /\s/.test(palavraLimpa)) {
    const regexLimite = new RegExp(`(^|[^a-z0-9])${escapada}([^a-z0-9]|$)`, "i");
    return regexLimite.test(descNorm);
  }

  return descNorm.includes(palavraLimpa);
}

function isInstagramUrl(url?: string): boolean {
  if (!url) return false;
  return /(?:^|\/\/)(?:www\.)?(?:instagram\.com|instagr\.am)(?:\/|$)/i.test(url.trim());
}

const LOJAS_POR_CATEGORIA: Record<string, string[]> = {
  mercado: ["diniz", "saoluiz", "atacadao"],
  saude: ["paguemenos", "feitosa"],
  utilidades: ["freitas", "corba"],
  construcao: ["casadoeletricista"],
};

const PALAVRAS_POR_CATEGORIA: Record<string, string[]> = {
  alimentacao: [
    "arroz", "feijao", "acucar", "oleo", "macarrao", "carne", "frango", "queijo",
    "biscoito", "pao", "chocolate", "cereal", "fruta", "pitaia", "panetone", "bolo",
    "molho", "tempero", "farinha", "manteiga", "margarina", "iogurte", "presunto",
    "salsicha", "ovo", "azeite", "bolacha", "sorvete", "pizza", "hamburguer", "leite condensado",
  ],
  bebidas: [
    "cerveja", "suco", "refrigerante", "agua", "vinho", "whisky", "vodka", "energetico",
    "cha", "achocolatado", "guarana", "coca", "pepsi", "heineken", "budweiser", "brahma",
    "skol", "itaipava", "sprite", "fanta", "leite", "cafe", "espumante", "gin", "isotonic",
  ],
  saude: [
    "dipirona", "paracetamol", "vitamina", "xarope", "comprimido", "capsula", "pomada",
    "nasal", "neosoro", "suplemento", "termometro", "curativo", "alcool", "dorflex",
    "advil", "benegrip", "medicamento", "remedio", "solucao", "gotas", "mg",
  ],
  beleza: [
    "shampoo", "condicionador", "sabonete", "hidratante", "creme", "protetor solar",
    "desodorante", "perfume", "maquiagem", "batom", "esmalte", "tintura", "cabelo",
    "facial", "serum", "colonia", "escova", "secador", "barbear", "depil",
  ],
  kids: [
    "fralda", "lenco umedecido", "mamadeira", "chupeta", "infantil", "bebe", "brinquedo",
    "assadura", "aptamil", "ninho", "nan", "kids",
  ],
  utilidades: [
    "panela", "copo", "prato", "jarra", "talher", "garrafa", "pote", "balde", "vassoura",
    "rodo", "lixeira", "tapete", "toalha", "lencol", "travesseiro", "organizador", "forma",
    "frigideira", "chaleira", "batedeira", "liquidificador", "air fryer", "fritadeira",
    "cafeteira", "ventilador", "ferro", "aspirador", "lampada", "extensao", "lanterna",
  ],
  tecnologia: [
    "celular", "fone", "carregador", "cabo", "usb", "caixa de som", "mouse", "teclado",
    "smart", "notebook", "tablet", "pilha", "bateria", "eletronico",
  ],
  moveis: [
    "cadeira", "mesa", "sofa", "estante", "armario", "cama", "colchao", "banqueta",
    "rack", "prateleira",
  ],
};

function pertenceACategoria(item: OfertaWeb, categoriaSelecionada: string): boolean {
  const catNorm = normalizarTexto(categoriaSelecionada);

  if (item.categoria && normalizarTexto(item.categoria).includes(catNorm)) {
    return true;
  }

  const lojasDaCategoria = LOJAS_POR_CATEGORIA[catNorm];
  if (lojasDaCategoria?.includes(item.lojaId)) {
    return true;
  }

  const palavras = PALAVRAS_POR_CATEGORIA[catNorm];
  if (palavras) {
    const descNorm = normalizarTexto(item.descricao);
    return palavras.some((palavra) => correspondePalavraChave(descNorm, palavra));
  }

  return false;
}

function embaralhar<T>(array: T[]): T[] {
  const copia = [...array];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function intercalarPorLoja(gruposPorLoja: OfertaWeb[][]): OfertaWeb[] {
  const gruposEmbaralhados = gruposPorLoja.map((grupo) => embaralhar(grupo));
  const resultado: OfertaWeb[] = [];
  const maiorGrupo = Math.max(0, ...gruposEmbaralhados.map((g) => g.length));

  for (let i = 0; i < maiorGrupo; i++) {
    for (const grupo of gruposEmbaralhados) {
      if (grupo[i]) {
        resultado.push(grupo[i]);
      }
    }
  }

  return resultado;
}

function calcularDistanciaKm(
  origem: { latitude: number; longitude: number },
  destino: { latitude: number; longitude: number }
) {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(destino.latitude - origem.latitude);
  const dLon = toRad(destino.longitude - origem.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(origem.latitude)) *
      Math.cos(toRad(destino.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function getUnidadeMaisProxima(
  unidades: UnidadeLoja[] | undefined,
  userLocation: { latitude: number; longitude: number } | null
) {
  if (!unidades?.length || !userLocation) return null;

  let maisProxima = unidades[0];
  let menorDistancia = calcularDistanciaKm(userLocation, unidades[0]);

  for (let i = 1; i < unidades.length; i++) {
    const dist = calcularDistanciaKm(userLocation, unidades[i]);
    if (dist < menorDistancia) {
      menorDistancia = dist;
      maisProxima = unidades[i];
    }
  }

  return { unidade: maisProxima, distanciaKm: menorDistancia };
}

function parsePreco(preco: unknown): number {
  if (typeof preco === "number") {
    return Number.isFinite(preco) ? preco : Infinity;
  }

  const texto = String(preco ?? "").trim();
  if (!texto) return Infinity;

  const matchDecimalBr = texto.match(/(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+,\d{1,2})/);
  if (matchDecimalBr) {
    const normalizado = matchDecimalBr[1].replace(/\./g, "").replace(",", ".");
    const valor = parseFloat(normalizado);
    return Number.isFinite(valor) ? valor : Infinity;
  }

  const matchNumero = texto.match(/(\d+(?:\.\d+)?)/);
  if (!matchNumero) return Infinity;

  const valor = parseFloat(matchNumero[1]);
  return Number.isFinite(valor) ? valor : Infinity;
}

function formatarUltimaAtualizacao(ofertas: OfertaWeb[]): string | null {
  let maisRecente = 0;

  for (const item of ofertas) {
    if (!item.atualizadoEm) continue;
    const timestamp = Date.parse(item.atualizadoEm);
    if (!Number.isNaN(timestamp) && timestamp > maisRecente) {
      maisRecente = timestamp;
    }
  }

  if (!maisRecente) return null;

  const data = new Date(maisRecente);
  const dia = String(data.getDate()).padStart(2, "0");
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const hora = String(data.getHours()).padStart(2, "0");
  const minuto = String(data.getMinutes()).padStart(2, "0");

  return `${dia}/${mes} às ${hora}:${minuto}`;
}

export function OfertasWebSection({
  termoBusca,
  categoriaSelecionada,
  userLocation,
  ordenarPorPreco,
  ordenacaoManual,
  onOpenWhatsApp,
  onVerNoMapa,
  onReivindicarLoja,
  onStickyHeaderChange,
  onStickyHeaderPosition,
  stickyLayoutVersion,
  scrollTick = 0,
  onVirtualizedItemsChange,
}: OfertasWebSectionProps) {
  const [ofertas, setOfertas] = useState<OfertaWeb[]>([]);
  const [unidadesPorLoja, setUnidadesPorLoja] = useState<Record<string, UnidadeLoja[]>>({});
  const [carregando, setCarregando] = useState(true);
  const [ofertaSelecionada, setOfertaSelecionada] = useState<OfertaWeb | null>(null);
  const [modoVisualizacao, setModoVisualizacao] = useState<"horizontal" | "vertical">("horizontal");
  const [quantidadeVerticalVisivel, setQuantidadeVerticalVisivel] = useState(
    OFERTAS_VERTICAIS_INICIAIS
  );
  const [alturaImagemModal, setAlturaImagemModal] = useState(220);
  const [larguraModal, setLarguraModal] = useState(0);
  const [dimensoesImagemModal, setDimensoesImagemModal] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const sectionRef = useRef<View>(null);
  const headerRef = useRef<View>(null);
  const sectionHeightRef = useRef(0);
  const autoExpansionCountRef = useRef(0);

  useEffect(() => {
    const ofertasRef = ref(database, "ofertasMonitoradas");
    const unsubscribeOfertas = onValue(
      ofertasRef,
      (snapshot) => {
        const gruposPorLoja: OfertaWeb[][] = [];

        if (snapshot.exists()) {
          snapshot.forEach((lojaSnapshot) => {
            const lojaId = lojaSnapshot.key!;
            const itensDaLoja: OfertaWeb[] = [];

            lojaSnapshot.forEach((produtoSnapshot) => {
              itensDaLoja.push({
                id: produtoSnapshot.key!,
                lojaId,
                ...produtoSnapshot.val(),
              });
            });

            if (itensDaLoja.length > 0) {
              gruposPorLoja.push(itensDaLoja);
            }
          });
        }

        setOfertas(intercalarPorLoja(gruposPorLoja));
        setCarregando(false);
      },
      () => setCarregando(false)
    );

    const unidadesRef = ref(database, "unidadesMonitoradas");
    const unsubscribeUnidades = onValue(unidadesRef, (snapshot) => {
      if (snapshot.exists()) {
        setUnidadesPorLoja(snapshot.val());
      }
    });

    return () => {
      unsubscribeOfertas();
      unsubscribeUnidades();
    };
  }, []);

  const ofertasFiltradas = useMemo(() => {
    const busca = normalizarTexto(termoBusca.trim());

    let filtradas = ofertas;

    if (categoriaSelecionada) {
      filtradas = filtradas.filter((item) => pertenceACategoria(item, categoriaSelecionada));
    }

    if (busca) {
      const termos = busca.split(/\s+/).filter(Boolean);
      filtradas = filtradas.filter((item) => {
        const alvo = normalizarTexto(`${item.descricao} ${item.nomeLoja} ${item.cidade || ""}`);
        return termos.every((t) => alvo.includes(t));
      });
    }

    if (!busca && !categoriaSelecionada && !ordenacaoManual) {
      return filtradas;
    }

    return [...filtradas].sort((a, b) => {
      const precoA = parsePreco(a.preco);
      const precoB = parsePreco(b.preco);
      const distA =
        getUnidadeMaisProxima(unidadesPorLoja[a.lojaId], userLocation)?.distanciaKm ?? Infinity;
      const distB =
        getUnidadeMaisProxima(unidadesPorLoja[b.lojaId], userLocation)?.distanciaKm ?? Infinity;

      if (ordenarPorPreco) {
        if (precoA !== precoB) return precoA - precoB;
        return distA - distB;
      } else {
        const diffDist = distA - distB;
        if (Math.abs(diffDist) > 0.005) return diffDist;
        return precoA - precoB;
      }
    });
  }, [
    ofertas,
    termoBusca,
    categoriaSelecionada,
    unidadesPorLoja,
    userLocation,
    ordenarPorPreco,
    ordenacaoManual,
  ]);

  const ofertasLimitadas = ofertasFiltradas;

  useEffect(() => {
    setModoVisualizacao("horizontal");
    setQuantidadeVerticalVisivel(OFERTAS_VERTICAIS_INICIAIS);
  }, [termoBusca, categoriaSelecionada, ordenarPorPreco, stickyLayoutVersion]);

  useEffect(() => {
    if (modoVisualizacao === "vertical") {
      setQuantidadeVerticalVisivel(OFERTAS_VERTICAIS_INICIAIS);
    }
  }, [modoVisualizacao]);

  const ofertasVerticaisVisiveis = useMemo(
    () => ofertasLimitadas.slice(0, quantidadeVerticalVisivel),
    [ofertasLimitadas, quantidadeVerticalVisivel]
  );

  const restantesOfertasVerticais = Math.max(
    0,
    ofertasLimitadas.length - quantidadeVerticalVisivel
  );

  const carregarMaisOfertasVerticais = useCallback(() => {
    setQuantidadeVerticalVisivel((quantidadeAtual) =>
      Math.min(quantidadeAtual + OFERTAS_VERTICAIS_POR_CARREGAMENTO, ofertasLimitadas.length)
    );
  }, [ofertasLimitadas.length]);

  const ultimaAtualizacao = useMemo(
    () => formatarUltimaAtualizacao(ofertasLimitadas),
    [ofertasLimitadas]
  );

  const tituloSecao = termoBusca.trim()
    ? "Encontrado em sites locais"
    : categoriaSelecionada
      ? `Na Web (${categoriaSelecionada})`
      : "Monitorado na Web (Região)";

  const ofertasVerticais = useMemo(() => {
    const linhas: OfertaWebVerticalItem[] = [];

    for (let inicio = 0; inicio < ofertasVerticaisVisiveis.length; inicio += 4) {
      const bloco = ofertasVerticaisVisiveis.slice(inicio, inicio + 4);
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

      if (inicio + 4 < ofertasLimitadas.length) {
        linhas.push({ type: "ad", id: `ad-${bloco[bloco.length - 1].id}` });
      }
    }

    return linhas;
  }, [ofertasLimitadas.length, ofertasVerticaisVisiveis]);

  const abrirLinkExterno = async (url: string, ehInstagram: boolean) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        "Erro",
        ehInstagram ? "Não foi possível abrir o Instagram." : "Não foi possível abrir o site da loja."
      );
    }
  };

  const handleModalLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    setLarguraModal((larguraAtual) => (larguraAtual === width ? larguraAtual : width));
    if (dimensoesImagemModal) {
      setAlturaImagemModal(
        Math.min(width * (dimensoesImagemModal.height / dimensoesImagemModal.width), 600)
      );
    }
  };

  const handleImagemModalCarregada = (event: any) => {
    const { width, height } = event.nativeEvent.source ?? {};
    if (!width || !height) return;

    setDimensoesImagemModal({ width, height });
    if (larguraModal) {
      setAlturaImagemModal(Math.min(larguraModal * (height / width), 600));
    }
  };

  const formatarDataOferta = (data?: string) => {
    if (!data) return null;
    const timestamp = Date.parse(data);
    return Number.isNaN(timestamp) ? data : new Date(timestamp).toLocaleString("pt-BR");
  };

  const dataAtualizacaoOferta = ofertaSelecionada
    ? formatarDataOferta(ofertaSelecionada.atualizadoEm)
    : null;
  const unidadeProximaSelecionada = ofertaSelecionada
    ? getUnidadeMaisProxima(unidadesPorLoja[ofertaSelecionada.lojaId], userLocation)
    : null;
  const ofertaEhInstagram = isInstagramUrl(ofertaSelecionada?.urlProduto);

  const handleAbrirMapaDaOferta = useCallback(
    (oferta: OfertaWeb, unidade: UnidadeLoja) => {
      if (!onVerNoMapa) return;
      const local = {
        latitude: unidade.latitude,
        longitude: unidade.longitude,
        nome: `${oferta.nomeLoja} - ${unidade.nome}`,
      };
      setOfertaSelecionada(null);
      requestAnimationFrame(() => {
        onVerNoMapa(local);
      });
    },
    [onVerNoMapa]
  );

  const handleDenunciarOferta = useCallback(
    (oferta: OfertaWeb) => {
      const mensagem = [
        "Olá! Quero denunciar uma oferta no TaNoPreco.",
        "",
        `Produto: ${oferta.descricao}`,
        `Loja: ${oferta.nomeLoja}`,
        `Preço informado: ${oferta.preco}`,
        `Link da oferta: ${oferta.urlProduto}`,
        "",
        "Problema observado: ",
      ].join("\n");

      onOpenWhatsApp(WHATSAPP_ATENDIMENTO, mensagem);
    },
    [onOpenWhatsApp]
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

  const renderOfertaCard = useCallback(
    (item: OfertaWeb, vertical = false) => {
      const proxima = getUnidadeMaisProxima(unidadesPorLoja[item.lojaId], userLocation);

      return (
        <View style={[styles.card, vertical && styles.verticalCard]}>
          <TouchableOpacity
            style={styles.cardInfo}
            onPress={() => {
              setOfertaSelecionada(item);
              setAlturaImagemModal(220);
              setLarguraModal(0);
              setDimensoesImagemModal(null);
            }}
            activeOpacity={0.85}
            accessibilityLabel={`Ver detalhes de ${item.descricao}`}
          >
            <View style={styles.webTag}>
              <Text style={styles.webTagText}>Preço na Web</Text>
            </View>

            {item.imagemUrl ? (
              <Image source={{ uri: item.imagemUrl }} style={styles.image} resizeMode="contain" />
            ) : (
              <View style={[styles.image, styles.imagePlaceholder]}>
                <Feather name="shopping-bag" size={24} color={BRAND_COLORS.textMuted} />
              </View>
            )}

            <Text style={styles.descricao} numberOfLines={2}>
              {item.descricao}
            </Text>

            <Text style={styles.preco}>{item.preco}</Text>

            <Text style={styles.lojaNome} numberOfLines={1}>
              {item.nomeLoja}
            </Text>

            {proxima && (
              <Text style={styles.distanciaTexto} numberOfLines={1}>
                ≈ {proxima.distanciaKm.toFixed(1)} km • {proxima.unidade.nome}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      );
    },
    [unidadesPorLoja, userLocation]
  );

  const renderHeaderRow = useCallback(
    (sticky = false) => (
      <View
        ref={sticky ? undefined : headerRef}
        onLayout={sticky ? undefined : medirPosicaoHeader}
        style={[styles.headerRow, sticky && styles.stickyHeaderRow]}
      >
        <TouchableOpacity
          style={styles.headerTapArea}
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
            <Feather name="globe" size={16} color={BRAND_COLORS.primaryDark} />
            <Text style={styles.sectionTitle} numberOfLines={1}>
              {tituloSecao}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Text style={styles.countBadge}>{ofertasFiltradas.length} itens</Text>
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
    [medirPosicaoHeader, modoVisualizacao, ofertasFiltradas.length, tituloSecao]
  );

  const modalDetalhes = ofertaSelecionada ? (
    <ProductDetailsModal
      visible
      onClose={() => setOfertaSelecionada(null)}
      onCardLayout={handleModalLayout}
      onImageLoad={handleImagemModalCarregada}
      title={ofertaSelecionada.descricao}
      price={ofertaSelecionada.preco}
      imageUrl={ofertaSelecionada.imagemUrl || null}
      imageHeight={alturaImagemModal}
      placeholderText="Imagem do produto indisponível"
      imageOverlay={
        <View style={styles.modalWebTag}>
          <Text style={styles.modalWebTagText}>Preço na Web</Text>
        </View>
      }
      footer={
        <View style={styles.modalFooter}>
          <View style={styles.modalQuickActionsRow}>
            {unidadeProximaSelecionada && onVerNoMapa && (
              <TouchableOpacity
                style={[styles.modalActionButton, styles.modalMapButton]}
                onPress={() =>
                  handleAbrirMapaDaOferta(ofertaSelecionada, unidadeProximaSelecionada.unidade)
                }
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Ver ${ofertaSelecionada.nomeLoja} no mapa`}
              >
                <Feather name="map-pin" size={15} color={BRAND_COLORS.white} />
                <Text style={styles.modalActionButtonText} numberOfLines={1}>
                  Mapa
                </Text>
              </TouchableOpacity>
            )}

            {!!ofertaSelecionada.urlProduto && (
              <TouchableOpacity
                style={[
                  styles.modalActionButton,
                  styles.modalSiteButton,
                  ofertaEhInstagram && styles.modalInstagramButton,
                ]}
                onPress={() => abrirLinkExterno(ofertaSelecionada.urlProduto, ofertaEhInstagram)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={
                  ofertaEhInstagram ? "Abrir oferta no Instagram" : "Ver oferta no site da loja"
                }
              >
                <Feather
                  name={ofertaEhInstagram ? "instagram" : "external-link"}
                  size={15}
                  color={BRAND_COLORS.white}
                />
                <Text style={styles.modalActionButtonText} numberOfLines={1}>
                  {ofertaEhInstagram ? "Instagram" : "Site"}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.modalActionButton, styles.modalDenunciarButton]}
              onPress={() => handleDenunciarOferta(ofertaSelecionada)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Denunciar oferta de ${ofertaSelecionada.descricao}`}
            >
              <Feather name="flag" size={15} color="#b91c1c" />
              <Text style={styles.modalDenunciarText} numberOfLines={1}>
                Denunciar
              </Text>
            </TouchableOpacity>
          </View>

          {onReivindicarLoja && (
            <TouchableOpacity
              style={styles.modalReivindicarButton}
              onPress={() => onReivindicarLoja(ofertaSelecionada.nomeLoja)}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Text style={styles.modalReivindicarText}>É sua loja? Reivindicar</Text>
            </TouchableOpacity>
          )}
        </View>
      }
    >
      <Text style={styles.modalDetail}>
        <Text style={styles.modalDetailLabel}>Loja: </Text>
        {ofertaSelecionada.nomeLoja}
      </Text>
      {!!ofertaSelecionada.cidade && (
        <Text style={styles.modalDetail}>
          <Text style={styles.modalDetailLabel}>Cidade: </Text>
          {ofertaSelecionada.cidade}
        </Text>
      )}
      {!!ofertaSelecionada.categoria && (
        <Text style={styles.modalDetail}>
          <Text style={styles.modalDetailLabel}>Categoria: </Text>
          {ofertaSelecionada.categoria}
        </Text>
      )}
      {!!dataAtualizacaoOferta && (
        <Text style={styles.modalDetail}>
          <Text style={styles.modalDetailLabel}>Atualizado em: </Text>
          {dataAtualizacaoOferta}
        </Text>
      )}
    </ProductDetailsModal>
  ) : null;

  const virtualizedScrollTick = onVirtualizedItemsChange ? undefined : scrollTick;
  const virtualizedItems = useMemo<HomeVirtualizedListItem[]>(() => {
    if (carregando) {
      return [
        {
          key: "ofertas-loading",
          element: (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color={BRAND_COLORS.primary} />
            </View>
          ),
        },
      ];
    }

    if (ofertasLimitadas.length === 0) return [];

    const vertical = modoVisualizacao === "vertical";
    const items: HomeVirtualizedListItem[] = [
      {
        key: "ofertas-header",
        sectionHeader: true,
        stickyHeader: vertical ? renderHeaderRow(true) : null,
        element: <View style={styles.virtualSectionStart}>{renderHeaderRow()}</View>,
      },
    ];

    if (!vertical) {
      items.push({
        key: "ofertas-horizontal",
        element: (
          <View>
            <FlatList
              data={ofertasLimitadas}
              keyExtractor={(item) => item.id}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.listContent}
              initialNumToRender={8}
              maxToRenderPerBatch={10}
              windowSize={5}
              renderItem={({ item, index }) => (
                <React.Fragment key={item.id}>
                  {renderOfertaCard(item)}
                  {(index + 1) % PRODUTOS_POR_ADCARD === 0 && <AdCard />}
                </React.Fragment>
              )}
            />
          </View>
        ),
      });
    } else {
      for (const item of ofertasVerticais) {
        items.push({
          key: `ofertas-${item.id}`,
          element: (
            <View style={styles.virtualRow}>
              {item.type === "ad" ? (
                <AdCardLargo />
              ) : (
                <View style={styles.verticalProductRow}>
                  {item.items.map((oferta) => (
                    <React.Fragment key={oferta.id}>
                      {renderOfertaCard(oferta, true)}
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
        key: "ofertas-load-more",
        element: (
          <View style={styles.verMaisWrapper}>
            <VerMaisAutoButton
              restantes={restantesOfertasVerticais}
              loteSize={OFERTAS_VERTICAIS_POR_CARREGAMENTO}
              onLoadMore={carregarMaisOfertasVerticais}
              resetKey={`${termoBusca}:${categoriaSelecionada}:${ordenarPorPreco}:${modoVisualizacao}`}
              scrollTick={virtualizedScrollTick}
              autoExpansionCountRef={autoExpansionCountRef}
            />
          </View>
        ),
      });
    }

    items.push({
      key: "ofertas-disclaimer",
      element: (
        <View style={styles.virtualSectionEnd}>
          <View style={styles.disclaimerBox}>
            <Feather
              name="info"
              size={12}
              color={BRAND_COLORS.textMuted}
              style={styles.disclaimerIcon}
            />
            <Text style={styles.disclaimerText}>
              Preços coletados de sites públicos, sujeitos a alteração sem aviso prévio pela loja.
              {ultimaAtualizacao ? ` Última atualização: ${ultimaAtualizacao}.` : ""}
            </Text>
          </View>
        </View>
      ),
    });

    return items;
  }, [
    carregarMaisOfertasVerticais,
    carregando,
    categoriaSelecionada,
    ofertasLimitadas,
    ofertasVerticais,
    modoVisualizacao,
    ordenarPorPreco,
    renderHeaderRow,
    renderOfertaCard,
    restantesOfertasVerticais,
    virtualizedScrollTick,
    termoBusca,
    ultimaAtualizacao,
  ]);

  useEffect(() => {
    onVirtualizedItemsChange?.(virtualizedItems);
  }, [onVirtualizedItemsChange, virtualizedItems]);

  const handleSectionLayout = (event: LayoutChangeEvent) => {
    sectionHeightRef.current = event.nativeEvent.layout.height;
    medirPosicaoHeader();
  };

  useEffect(() => {
    if (carregando || ofertasLimitadas.length === 0 || modoVisualizacao !== "vertical") {
      onStickyHeaderChange?.(null);
      return;
    }

    onStickyHeaderChange?.(renderHeaderRow(true));
    medirPosicaoHeader();
  }, [
    carregando,
    medirPosicaoHeader,
    modoVisualizacao,
    ofertasLimitadas.length,
    ofertasVerticaisVisiveis.length,
    onStickyHeaderChange,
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
    return modalDetalhes;
  }

  if (carregando) {
    return (
      <View style={styles.loadingBox}>
        <ActivityIndicator size="small" color={BRAND_COLORS.primary} />
      </View>
    );
  }

  if (ofertasLimitadas.length === 0) {
    return null;
  }

  return (
    <View ref={sectionRef} style={styles.container} onLayout={handleSectionLayout}>
      {renderHeaderRow()}

      {modoVisualizacao === "horizontal" ? (
        <FlatList
          data={ofertasLimitadas}
          keyExtractor={(item) => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          initialNumToRender={8}
          maxToRenderPerBatch={10}
          windowSize={5}
          renderItem={({ item, index }) => (
            <React.Fragment key={item.id}>
              {renderOfertaCard(item)}
              {(index + 1) % PRODUTOS_POR_ADCARD === 0 && <AdCard />}
            </React.Fragment>
          )}
        />
      ) : (
        <View>
          <View style={styles.verticalListContent}>
            {ofertasVerticais.map((item) =>
              item.type === "ad" ? (
                <AdCardLargo key={item.id} />
              ) : (
                <View key={item.id} style={styles.verticalProductRow}>
                  {item.items.map((oferta) => (
                    <React.Fragment key={oferta.id}>
                      {renderOfertaCard(oferta, true)}
                    </React.Fragment>
                  ))}
                  {item.items.length === 1 && <View style={styles.verticalCardSpacer} />}
                </View>
              )
            )}
          </View>

          <View style={styles.verMaisWrapper}>
            <VerMaisAutoButton
              restantes={restantesOfertasVerticais}
              loteSize={OFERTAS_VERTICAIS_POR_CARREGAMENTO}
              onLoadMore={carregarMaisOfertasVerticais}
              resetKey={`${termoBusca}:${categoriaSelecionada}:${ordenarPorPreco}:${modoVisualizacao}`}
              scrollTick={scrollTick}
              autoExpansionCountRef={autoExpansionCountRef}
            />
          </View>
        </View>
      )}

      {modalDetalhes}

      <View style={styles.disclaimerBox}>
        <Feather
          name="info"
          size={12}
          color={BRAND_COLORS.textMuted}
          style={styles.disclaimerIcon}
        />
        <Text style={styles.disclaimerText}>
          Preços coletados de sites públicos, sujeitos a alteração sem aviso prévio pela loja.
          {ultimaAtualizacao ? ` Última atualização: ${ultimaAtualizacao}.` : ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingBox: {
    paddingVertical: 16,
    alignItems: "center",
  },
  container: {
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
  headerRow: {
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  headerTapArea: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  stickyHeaderRow: {
    marginBottom: 0,
    paddingVertical: 8,
    backgroundColor: BRAND_COLORS.surfaceSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BRAND_COLORS.border,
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
  verticalProductRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  verticalCard: {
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
  card: {
    width: 175,
    backgroundColor: BRAND_COLORS.surface,
    borderRadius: 12,
    padding: 10,
    marginRight: 10,
    borderWidth: 1,
    borderColor: BRAND_COLORS.border,
    elevation: 2,
  },
  cardInfo: {
    alignSelf: "stretch",
  },
  webTag: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(10, 79, 203, 0.1)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 6,
  },
  webTagText: {
    fontSize: 10,
    fontWeight: "700",
    color: BRAND_COLORS.primaryDark,
  },
  image: {
    width: "100%",
    height: 95,
    borderRadius: 8,
    marginBottom: 8,
    backgroundColor: "#fff",
  },
  imagePlaceholder: {
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: BRAND_COLORS.surfaceSoft,
  },
  descricao: {
    fontSize: 13,
    fontWeight: "600",
    color: BRAND_COLORS.text,
    minHeight: 34,
  },
  preco: {
    fontSize: 16,
    fontWeight: "900",
    color: BRAND_COLORS.success,
    marginTop: 4,
  },
  lojaNome: {
    fontSize: 11,
    fontWeight: "700",
    color: BRAND_COLORS.text,
    marginTop: 2,
  },
  distanciaTexto: {
    fontSize: 10,
    color: BRAND_COLORS.primary,
    fontWeight: "700",
    marginTop: 2,
  },
  modalFooter: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: BRAND_COLORS.border,
  },
  modalQuickActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalActionButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: 999,
  },
  modalMapButton: {
    backgroundColor: BRAND_COLORS.primary,
  },
  modalSiteButton: {
    backgroundColor: BRAND_COLORS.success,
  },
  modalInstagramButton: {
    backgroundColor: "#E1306C",
  },
  modalDenunciarButton: {
    backgroundColor: "#fff1f2",
    borderWidth: 1,
    borderColor: "#fecdd3",
  },
  modalActionButtonText: {
    color: BRAND_COLORS.white,
    fontSize: 13,
    fontWeight: "700",
    flexShrink: 1,
  },
  modalDenunciarText: {
    color: "#b91c1c",
    fontSize: 13,
    fontWeight: "700",
    flexShrink: 1,
  },
  modalReivindicarButton: {
    alignItems: "center",
    paddingVertical: 10,
    marginTop: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BRAND_COLORS.border,
  },
  modalReivindicarText: {
    fontSize: 13,
    color: BRAND_COLORS.primaryDark,
    fontWeight: "700",
  },
  disclaimerBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 8,
    paddingHorizontal: 6,
    gap: 5,
  },
  disclaimerIcon: {
    marginTop: 1,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 10,
    lineHeight: 14,
    color: BRAND_COLORS.textMuted,
  },
  modalWebTag: {
    position: "absolute",
    left: 12,
    top: 12,
    backgroundColor: "rgba(10, 79, 203, 0.9)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  modalWebTagText: {
    color: BRAND_COLORS.white,
    fontSize: 11,
    fontWeight: "700",
  },
  modalDetail: {
    fontSize: 14,
    color: BRAND_COLORS.text,
    marginTop: 6,
  },
  modalDetailLabel: {
    fontWeight: "700",
  },
});