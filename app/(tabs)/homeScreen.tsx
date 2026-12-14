import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  TextInput,
  Image,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Alert,
  Switch,
  Platform,
  ScrollView,
  Dimensions,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { database, auth } from "../../firebaseConfig";
import { ref, onValue, set, get, update, increment } from "firebase/database";
import { signOut } from "firebase/auth";
import { useFocusEffect } from "@react-navigation/native";
import MapView, { Marker, Region } from "react-native-maps";
import * as Location from "expo-location";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import AdCardLargo from "../components/AdCardLargo";
import { DestaquesNoticias } from "../components/DestaquesNoticias";
import { useAuth } from "../../context/AuthContext";
import { ProdutoCard } from "../components/ProdutoCard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { AppHeader } from "../components/shell/AppHeader";
import { DrawerMenu } from "../components/shell/DrawerMenu";
import { ProductDetailsModal } from "../components/ProductDetailsModal";
import { BRAND_COLORS } from "@/constants/BrandColors";
import { CompanyVerifiedBadge } from "../components/CompanyVerifiedBadge";
import { EmpresasDestaque } from "../components/EmpresasDestaque";
import { EmpresaDetalhesModal } from "../components/EmpresaDetalhesModal";
import { OfertasWebSection } from "../components/OfertasWebSection";

const isExpoGo =
  Constants.appOwnership === "expo" || Constants.executionEnvironment === "storeClient";
let speechRecognitionModule: any = null;

if (!isExpoGo) {
  try {
    speechRecognitionModule = require("expo-speech-recognition").ExpoSpeechRecognitionModule;
  } catch {
    speechRecognitionModule = null;
  }
}

function useOptionalSpeechRecognitionEvent(eventName: string, listener: (event: any) => void) {
  useEffect(() => {
    if (!speechRecognitionModule?.addListener) return;
    const subscription = speechRecognitionModule.addListener(eventName, listener);
    return () => subscription.remove();
  }, [eventName, listener]);
}

// ----------------------------------------------------
// 1. CONSTANTES E CONFIGURAÇÕES
// ----------------------------------------------------

const { width } = Dimensions.get("window");

const CARD_MARGIN = 12;
const CARD_WIDTH = (width - CARD_MARGIN * 3) / 2;

const PRODUTOS_INICIAIS = 4;
const PRODUTOS_POR_CARREGAMENTO = 8;
const PRODUTOS_POR_ADCARD_LARGO = 4;
const CATALOGO_CACHE_KEY = "catalogo_publico_cache_v1";

interface ProdutoComEmpresa {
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

interface EmpresaData {
  nomeEmpresa: string;
  latitude?: number;
  longitude?: number;
  instagram?: string;
  telefone?: string;
  verificado?: boolean;
  imagem?: string;
}

const categoriaImagens: { [key: string]: any } = {
  Alimentação: require("../../assets/categorias/alimentacao.png"),
  Bebidas: require("../../assets/categorias/bebidas.png"),
  Serviços: require("../../assets/categorias/servico.png"),
  Moda: require("../../assets/categorias/moda.png"),
  Saúde: require("../../assets/categorias/saude.png"),
  Beleza: require("../../assets/categorias/beleza.png"),
  Tecnologia: require("../../assets/categorias/tecnologia.png"),
  Móveis: require("../../assets/categorias/moveis.png"),
  Kids: require("../../assets/categorias/kids.png"),
  Imóveis: require("../../assets/categorias/imoveis.png"),
  Construção: require("../../assets/categorias/construcao.png"),
  Autos: require("../../assets/categorias/autos.png"),
  Mercado: require("../../assets/categorias/mercado.png"),
  Utilidades: require("../../assets/categorias/utilidades.png"),
  Outros: require("../../assets/categorias/outros.png"),
};

const categorias = [
  { nome: "Alimentação" },
  { nome: "Bebidas" },
  { nome: "Moda" },
  { nome: "Saúde" },
  { nome: "Beleza" },
  { nome: "Kids" },
  { nome: "Serviços" },
  { nome: "Tecnologia" },
  { nome: "Móveis" },
  { nome: "Imóveis" },
  { nome: "Construção" },
  { nome: "Autos" },
  { nome: "Mercado" },
  { nome: "Utilidades" },
  { nome: "Outros" },
];

function removerAcentos(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function tokenizarBusca(termo: string): string[] {
  return termo
    .split(/\s+/)
    .map((parte) => removerAcentos(parte.trim()))
    .filter((parte) => parte.length > 0);
}

function calcularRelevanciaBusca(produto: ProdutoComEmpresa, termos: string[]) {
  if (!termos.length) {
    return { total: 0, descricao: 0, categoria: 0, empresa: 0 };
  }

  const descricao = removerAcentos(produto.descricao || "");
  const categoria = removerAcentos(produto.categoria || "");
  const palavrasChave = removerAcentos(produto.palavrasChave || "");
  const empresa = removerAcentos(produto.nomeEmpresa || "");

  let descricaoHits = 0;
  let categoriaHits = 0;
  let empresaHits = 0;

  for (const termo of termos) {
    if (descricao.includes(termo)) descricaoHits += 1;
    if (categoria.includes(termo) || palavrasChave.includes(termo)) categoriaHits += 1;
    if (empresa.includes(termo)) empresaHits += 1;
  }

  const total = descricaoHits + categoriaHits + empresaHits;

  return {
    total,
    descricao: descricaoHits,
    categoria: categoriaHits,
    empresa: empresaHits,
  };
}

function calcularDistancia(userLocation: any, empresaLocation: any) {
  if (!userLocation || !empresaLocation) return null;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const R = 6371; // km
  const dLat = toRad(empresaLocation.latitude - userLocation.latitude);
  const dLon = toRad(empresaLocation.longitude - userLocation.longitude);
  const lat1 = toRad(userLocation.latitude);
  const lat2 = toRad(empresaLocation.latitude);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getProdutoLocation(
  produto: ProdutoComEmpresa
): { latitude: number; longitude: number; isProdutoLocation: boolean } | null {
  if (produto.localizacaoDiferente && produto.latitudeProduto && produto.longitudeProduto) {
    return {
      latitude: produto.latitudeProduto,
      longitude: produto.longitudeProduto,
      isProdutoLocation: true,
    };
  } else if (produto.latitudeEmpresa && produto.longitudeEmpresa) {
    return {
      latitude: produto.latitudeEmpresa,
      longitude: produto.longitudeEmpresa,
      isProdutoLocation: false,
    };
  }
  return null;
}

// ----------------------------------------------------
// 2. COMPONENTE PRINCIPAL
// ----------------------------------------------------

export default function HomeScreen() {
  const { deviceId, user } = useAuth();
  const insets = useSafeAreaInsets();

  const [ordenacaoManual, setOrdenacaoManual] = useState(false);
  const [produtosComEmpresa, setProdutosComEmpresa] = useState<ProdutoComEmpresa[]>([]);
  const [quantidadeProdutosVisiveis, setQuantidadeProdutosVisiveis] = useState(PRODUTOS_INICIAIS);
  const [termoBusca, setTermoBusca] = useState("");
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string | null>(null);
  const [ordenarPorPreco, setOrdenarPorPreco] = useState(true);
  const [loadingInicial, setLoadingInicial] = useState(true);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const [mostrarFiltrosManual, setMostrarFiltrosManual] = useState(true);
  const [painelFiltroForaDaTela, setPainelFiltroForaDaTela] = useState(false);
  const [alturaPainelFiltro, setAlturaPainelFiltro] = useState(0);
  const [drawerMenuVisible, setDrawerMenuVisible] = useState(false);
  const [mostrarMapa, setMostrarMapa] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [mostrarDicaEsquerda, setMostrarDicaEsquerda] = useState(false);
  const [mostrarDicaDireita, setMostrarDicaDireita] = useState(false);
  const [larguraViewportCategorias, setLarguraViewportCategorias] = useState(0);
  const [larguraConteudoCategorias, setLarguraConteudoCategorias] = useState(0);
  const [selectedLocation, setSelectedLocation] = useState<any>(null);
  const [mapRegion, setMapRegion] = useState<Region>({
    latitude: -7.2345,
    longitude: -39.4056,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  });
  const [empresas, setEmpresas] = useState<{ [key: string]: EmpresaData }>({});
  const [imagemModalVisivel, setImagemModalVisivel] = useState(false);
  const [imagemModalUrl, setImagemModalUrl] = useState<string | null>(null);
  const [imagemModalAltura, setImagemModalAltura] = useState(220);
  const [modalDimensoes, setModalDimensoes] = useState({ width: 0, height: 0 });
  const [produtoModal, setProdutoModal] = useState<ProdutoComEmpresa | null>(null);
  const [empresaDetalhesId, setEmpresaDetalhesId] = useState<string | null>(null);

  const mapRef = useRef<MapView>(null);
  const listaRef = useRef<FlatList<any>>(null);
  const listaViewportRef = useRef<View>(null);
  const categoriasScrollXRef = useRef(0);
  const painelFiltroForaDaTelaRef = useRef(false);
  const scrollOffsetYRef = useRef(0);
  const stickyOffersHeaderEnabledRef = useRef(false);
  const stickyOffersHeaderScreenYRef = useRef<number | null>(null);
  const stickyOffersSectionBottomScreenYRef = useRef<number | null>(null);
  const stickyOffersListTopScreenYRef = useRef<number | null>(null);
  const stickyOffersHeaderOffsetRef = useRef<number | null>(null);
  const stickyOffersSectionEndOffsetRef = useRef<number | null>(null);
  const [stickyOffersHeader, setStickyOffersHeader] = useState<React.ReactNode | null>(null);
  const [stickyOffersHeaderVisible, setStickyOffersHeaderVisible] = useState(false);
  const stickyDestaquesHeaderEnabledRef = useRef(false);
  const stickyDestaquesHeaderScreenYRef = useRef<number | null>(null);
  const stickyDestaquesSectionBottomScreenYRef = useRef<number | null>(null);
  const stickyDestaquesHeaderOffsetRef = useRef<number | null>(null);
  const stickyDestaquesSectionEndOffsetRef = useRef<number | null>(null);
  const [stickyDestaquesHeader, setStickyDestaquesHeader] = useState<React.ReactNode | null>(null);
  const [stickyDestaquesHeaderVisible, setStickyDestaquesHeaderVisible] = useState(false);

  const filtrosVisiveis = mostrarFiltrosManual;
  const mostrarBotaoFiltro = !filtrosVisiveis || painelFiltroForaDaTela;

  useOptionalSpeechRecognitionEvent("start", () => {
    setIsListening(true);
  });

  useOptionalSpeechRecognitionEvent("end", () => {
    setIsListening(false);
  });

  useOptionalSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results[0]?.transcript?.trim();
    if (transcript) {
      setTermoBusca(transcript);
    }
  });

  useOptionalSpeechRecognitionEvent("error", (event) => {
    setIsListening(false);
    if (event.error !== "aborted" && event.error !== "no-speech") {
      Alert.alert("Busca por voz", "Nao foi possivel reconhecer sua fala. Tente novamente.");
    }
  });

  const atualizarDicasCategorias = useCallback(
    (scrollX: number, contentWidth: number, viewportWidth: number) => {
      const temOverflow = contentWidth > viewportWidth + 1;

      if (!temOverflow) {
        setMostrarDicaEsquerda(false);
        setMostrarDicaDireita(false);
        return;
      }

      setMostrarDicaEsquerda(scrollX > 8);
      setMostrarDicaDireita(scrollX + viewportWidth < contentWidth - 8);
    },
    []
  );

  const handleVerNoMapaWeb = useCallback(
    (local: { latitude: number; longitude: number; nome: string }) => {
      setSelectedLocation({
        latitude: local.latitude,
        longitude: local.longitude,
        nome: local.nome,
      });
      setMapRegion({
        latitude: local.latitude,
        longitude: local.longitude,
        latitudeDelta: 0.0922,
        longitudeDelta: 0.0421,
      });
      setMostrarMapa(true);
    },
    []
  );

  const handleImagePress = useCallback((produto: ProdutoComEmpresa) => {
    setProdutoModal(produto);
    setImagemModalUrl(produto.imagemUrl ?? null);
    setImagemModalAltura(220);
    setImagemModalVisivel(true);
  }, []);

  const handleImagemModalCarregada = useCallback(
    (event: any) => {
      const { width: imagemLargura, height: imagemAltura } = event.nativeEvent.source ?? {};
      if (!imagemLargura || !imagemAltura || !modalDimensoes.width) return;

      const alturaProporcional = modalDimensoes.width * (imagemAltura / imagemLargura);
      setImagemModalAltura(Math.min(alturaProporcional, 600));
    },
    [modalDimensoes.width]
  );

  const handleVerNoMapa = useCallback((produto: ProdutoComEmpresa) => {
    const location = getProdutoLocation(produto);
    if (location) {
      setSelectedLocation({
        latitude: location.latitude,
        longitude: location.longitude,
        nome: produto.nomeEmpresa,
        empresaId: produto.empresaId,
        produtoId: produto.id,
      });
      setMapRegion({
        latitude: location.latitude,
        longitude: location.longitude,
        latitudeDelta: 0.0922,
        longitudeDelta: 0.0421,
      });
      setMostrarMapa(true);
    } else {
      Alert.alert(
        "Localização Indisponível",
        "Esta empresa/produto não possui uma localização cadastrada."
      );
    }
  }, []);

  const handleAbrirEmpresa = useCallback((empresaId: string) => {
    setEmpresaDetalhesId(empresaId);
  }, []);

  const handleFecharEmpresaDetalhes = useCallback(() => {
    setEmpresaDetalhesId(null);
  }, []);

  const handleVerNoMapaViaModal = useCallback(
    (produto: ProdutoComEmpresa) => {
      setImagemModalVisivel(false);
      setProdutoModal(null);

      setTimeout(() => {
        handleVerNoMapa(produto);
      }, 140);
    },
    [handleVerNoMapa]
  );

  const handleVerMaisProdutosDaEmpresaViaModal = useCallback(
    (produto: ProdutoComEmpresa) => {
      setImagemModalVisivel(false);
      setProdutoModal(null);

      setTimeout(() => {
        handleAbrirEmpresa(produto.empresaId);
      }, 140);
    },
    [handleAbrirEmpresa]
  );

  const openInstagramProfile = useCallback(async (username: string | undefined) => {
    if (!username) {
      Alert.alert("Instagram não informado", "Esta empresa não possui um Instagram cadastrado.");
      return;
    }
    const user = username.replace("@", "");
    try {
      await Linking.openURL(`https://www.instagram.com/${user}`);
    } catch {
      Alert.alert("Erro", "Erro ao abrir Instagram.");
    }
  }, []);

  const openWhatsApp = useCallback((telefone: string | undefined, mensagem?: string) => {
    if (!telefone) {
      Alert.alert("WhatsApp não informado", "Esta empresa não possui telefone.");
      return;
    }
    const numeroLimpo = telefone.replace(/\D/g, "");
    const numeroComDdi = numeroLimpo.startsWith("55") ? numeroLimpo : `55${numeroLimpo}`;
    const texto = mensagem ? `?text=${encodeURIComponent(mensagem)}` : "";
    Linking.openURL(`https://wa.me/${numeroComDdi}${texto}`).catch(() =>
      Alert.alert("Erro", "Não foi possível abrir o WhatsApp.")
    );
  }, []);

  const handleReivindicarLoja = useCallback(
    (nomeLoja: string) => {
      const msg = `Olá! Sou responsável pela loja ${nomeLoja} e gostaria de gerenciar minhas ofertas no TaNoPreco.`;
      openWhatsApp("5588981026505", msg);
    },
    [openWhatsApp]
  );

  const votarProduto = useCallback(
    async (produtoId: string, tipo: "like" | "unlike") => {
      if (!deviceId) return;
      const produtoVotado = produtosComEmpresa.find((p) => p.id === produtoId);
      if (!produtoVotado) return;

      const empresaId = produtoVotado.empresaId;
      const votoRef = ref(database, `votos/${produtoId}/${deviceId}`);
      const votoSnapshot = await get(votoRef);
      const produtoRef = ref(database, `produtos/${empresaId}/${produtoId}`);

      if (votoSnapshot.exists()) {
        if (votoSnapshot.val().tipo === tipo) {
          Alert.alert("Voto Já Registrado", `Retirar seu voto?`, [
            { text: "Não", style: "cancel" },
            {
              text: "Sim",
              onPress: async () => {
                await set(votoRef, null);
                await update(produtoRef, { [tipo]: increment(-1) });
                setProdutosComEmpresa((prev) =>
                  prev.map((p) =>
                    p.id === produtoId ? { ...p, [tipo]: Math.max(0, (p[tipo] || 0) - 1) } : p
                  )
                );
                Alert.alert("Sucesso", "Voto retirado.");
              },
              style: "destructive",
            },
          ]);
          return;
        }
      }

      Alert.alert(tipo === "like" ? "VOTO POSITIVO" : "VOTO NEGATIVO", "Confirmar voto?", [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Confirmar",
          onPress: async () => {
            await set(votoRef, { tipo });
            await update(produtoRef, { [tipo]: increment(1) });
            setProdutosComEmpresa((prev) =>
              prev.map((p) => (p.id === produtoId ? { ...p, [tipo]: (p[tipo] || 0) + 1 } : p))
            );
          },
        },
      ]);
    },
    [deviceId, produtosComEmpresa]
  );

  useEffect(() => {
    const unsubscribe = onValue(ref(database, "usuariosEmpresa"), (snapshot) => {
      const data: { [key: string]: EmpresaData } = {};
      snapshot.forEach((snap) => {
        data[snap.key!] = snap.val();
      });
      setEmpresas(data);
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    let ativo = true;

    AsyncStorage.getItem(CATALOGO_CACHE_KEY)
      .then((valor) => {
        if (!ativo || !valor) return;

        const cache = JSON.parse(valor) as {
          empresas?: { [key: string]: EmpresaData };
          produtos?: ProdutoComEmpresa[];
        };

        if (cache.empresas && cache.produtos) {
          setEmpresas(cache.empresas);
          setProdutosComEmpresa(cache.produtos);
          setLoadingInicial(false);
        }
      })
      .catch(() => undefined);

    return () => {
      ativo = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!Object.keys(empresas).length) {
        return;
      }
      const produtosRef = ref(database, "produtos");
      get(produtosRef)
        .then((snapshot) => {
          const data: ProdutoComEmpresa[] = [];
          if (snapshot.exists()) {
            snapshot.forEach((userSnapshot) => {
              const empresaId = userSnapshot.key!;
              const empresaInfo = empresas[empresaId];
              if (empresaInfo) {
                userSnapshot.forEach((produtoSnapshot) => {
                  const produto = produtoSnapshot.val();
                  data.push({
                    id: produtoSnapshot.key!,
                    ...produto,
                    empresaId,
                    nomeEmpresa: empresaInfo.nomeEmpresa,
                    verificado: empresaInfo.verificado === true,
                    latitudeEmpresa: empresaInfo.latitude || 0,
                    longitudeEmpresa: empresaInfo.longitude || 0,
                    latitudeProduto: produto.latitude || null,
                    longitudeProduto: produto.longitude || null,
                    localizacaoDiferente: !!produto.localizacaoDiferente,
                    dataFinalOferta: produto.dataFinalOferta,
                    enquantoDurarEstoque: !!produto.enquantoDurarEstoque,
                    destaque: produto.destaque,
                    palavrasChave: produto.palavrasChave,
                    like: produto.like || 0,
                    unlike: produto.unlike || 0,
                    ordemAleatoria: Math.random(),
                  });
                });
              }
            });
          }
          setProdutosComEmpresa(data);
          AsyncStorage.setItem(
            CATALOGO_CACHE_KEY,
            JSON.stringify({
              empresas,
              produtos: data,
            })
          ).catch(() => undefined);
          setLoadingInicial(false);
        })
        .catch(() => {
          setLoadingInicial(false);
        });
      (async () => {
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          let location = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
          setUserLocation({
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
          });
        }
      })();
    }, [empresas])
  );

  useEffect(() => {
    if (mostrarMapa && userLocation && selectedLocation && mapRef.current) {
      const coords = [
        userLocation,
        { latitude: selectedLocation.latitude, longitude: selectedLocation.longitude },
      ];
      setTimeout(
        () =>
          mapRef.current?.fitToCoordinates(coords, {
            edgePadding: { top: 100, right: 50, bottom: 50, left: 50 },
            animated: true,
          }),
        300
      );
    }
  }, [mostrarMapa, userLocation, selectedLocation]);

  const termosBusca = useMemo(() => tokenizarBusca(termoBusca), [termoBusca]);

  const produtosValidos = useMemo(() => {
    return produtosComEmpresa.filter((produto) => {
      if (categoriaSelecionada) {
        const categoriaNormalizada = removerAcentos(categoriaSelecionada);
        const categoriaExisteNoProduto =
          removerAcentos(produto.categoria || "").includes(categoriaNormalizada) ||
          removerAcentos(produto.palavrasChave || "").includes(categoriaNormalizada);

        if (!categoriaExisteNoProduto) return false;
      }

      if (termosBusca.length > 0) {
        const matchScore = calcularRelevanciaBusca(produto, termosBusca).total;
        if (matchScore === 0) return false;
      }

      return true;
    });
  }, [produtosComEmpresa, categoriaSelecionada, termosBusca]);

  const produtoModalAtualizado = useMemo(() => {
    if (!produtoModal) return null;
    return produtosComEmpresa.find((produto) => produto.id === produtoModal.id) ?? produtoModal;
  }, [produtoModal, produtosComEmpresa]);

  const empresaDetalhesSelecionada = useMemo(() => {
    if (!empresaDetalhesId) return null;
    const dados = empresas[empresaDetalhesId];
    if (!dados) return null;
    return { id: empresaDetalhesId, ...dados };
  }, [empresaDetalhesId, empresas]);

  const produtosDaEmpresaSelecionada = useMemo(() => {
    if (!empresaDetalhesId) return [];
    return produtosComEmpresa.filter((produto) => produto.empresaId === empresaDetalhesId);
  }, [empresaDetalhesId, produtosComEmpresa]);

  const tituloDaLista =
    (termoBusca.length >= 3 && categoriaSelecionada) ||
      (!(termoBusca.length >= 3) && categoriaSelecionada)
      ? `Resultados da busca (${categoriaSelecionada})`
      : termoBusca.length >= 3 && categoriaSelecionada === null
        ? `Resultados da busca`
        : "Veja todos os nossos produtos!";

  const produtosOrdenados = useMemo(() => {
    return [...produtosValidos].sort((a, b) => {
      const buscaAtiva = termosBusca.length > 0;

      if (!ordenacaoManual && !buscaAtiva && !categoriaSelecionada) {
        return (a.ordemAleatoria || 0) - (b.ordemAleatoria || 0);
      }

      if (buscaAtiva) {
        const scoreA = calcularRelevanciaBusca(a, termosBusca);
        const scoreB = calcularRelevanciaBusca(b, termosBusca);

        const prioridadeA = scoreA.descricao * 100 + scoreA.categoria * 10 + scoreA.empresa;
        const prioridadeB = scoreB.descricao * 100 + scoreB.categoria * 10 + scoreB.empresa;

        if (prioridadeA !== prioridadeB) {
          return prioridadeB - prioridadeA;
        }

        if (scoreA.total !== scoreB.total) {
          return scoreB.total - scoreA.total;
        }
      }

      const getPreco = (p: ProdutoComEmpresa) => {
        if (!p.preco) return Infinity;
        const valorLimpo = p.preco.replace("R$", "").replace(/\./g, "").replace(",", ".");
        const valor = parseFloat(valorLimpo.trim());
        return Number.isNaN(valor) ? Infinity : valor;
      };

      const getDist = (p: ProdutoComEmpresa) => {
        const loc = getProdutoLocation(p);
        return userLocation && loc ? calcularDistancia(userLocation, loc) ?? Infinity : Infinity;
      };

      const precoA = getPreco(a);
      const precoB = getPreco(b);
      const distA = getDist(a);
      const distB = getDist(b);

      if (ordenarPorPreco) {
        if (precoA !== precoB) {
          return precoA - precoB;
        }
        return distA - distB;
      } else {
        const diffDist = distA - distB;

        if (Math.abs(diffDist) > 0.005) {
          return diffDist;
        }

        return precoA - precoB;
      }
    });
  }, [
    produtosValidos,
    ordenacaoManual,
    termosBusca,
    categoriaSelecionada,
    ordenarPorPreco,
    userLocation,
  ]);

  useEffect(() => {
    setQuantidadeProdutosVisiveis(PRODUTOS_INICIAIS);
  }, [termoBusca, categoriaSelecionada, ordenarPorPreco]);

  const produtosDestaqueNoticias = useMemo(
    () =>
      produtosOrdenados
        .filter((produto) => produto.destaque)
        .map((produto) => ({
          ...produto,
          instagram: empresas[produto.empresaId]?.instagram,
          telefone: empresas[produto.empresaId]?.telefone,
        })),
    [produtosOrdenados, empresas]
  );
  const destaquesStickyLayoutVersion = produtosDestaqueNoticias
    .map((produto) => produto.id)
    .join(",");

  const handleDestaquePress = useCallback(
    (produto: any) => {
      const produtoCompleto = produtosComEmpresa.find((item) => item.id === produto.id);
      if (produtoCompleto) {
        handleImagePress(produtoCompleto);
      }
    },
    [produtosComEmpresa, handleImagePress]
  );

  const handleDestaqueVerNoMapa = useCallback(
    (produto: any) => {
      const produtoCompleto = produtosComEmpresa.find((item) => item.id === produto.id);
      if (produtoCompleto) {
        handleVerNoMapa(produtoCompleto);
      }
    },
    [produtosComEmpresa, handleVerNoMapa]
  );

  const openExternalMap = (lat: number, lon: number, label: string) => {
    const url = Platform.select({
      ios: `maps:0,0?q=${lat},${lon}(${label})`,
      android: `geo:0,0?q=${lat},${lon}(${label})`,
    });
    Linking.openURL(url!).catch(() =>
      Linking.openURL(`http://maps.google.com/maps?q=${lat},${lon}`)
    );
  };

  const renderProduto = useCallback(
    (item: ProdutoComEmpresa) => {
      const emp = empresas[item.empresaId];
      if (!emp) return null;
      return (
        <ProdutoCard
          produto={item}
          empresaInfo={emp}
          userLocation={userLocation}
          deviceId={deviceId}
          votarProduto={votarProduto}
          handleVerNoMapa={handleVerNoMapa}
          openInstagramProfile={openInstagramProfile}
          openWhatsApp={openWhatsApp}
          onImagePress={handleImagePress}
          cardStyle={styles.produtoCardGrade}
        />
      );
    },
    [
      empresas,
      userLocation,
      deviceId,
      handleImagePress,
      votarProduto,
      handleVerNoMapa,
      openInstagramProfile,
      openWhatsApp,
    ]
  );

  const produtosVisiveis = useMemo(
    () => produtosOrdenados.slice(0, quantidadeProdutosVisiveis),
    [produtosOrdenados, quantidadeProdutosVisiveis]
  );

  const linhasGradeProdutos = useMemo(() => {
    const linhas: Array<{ key: string; produtos: ProdutoComEmpresa[]; isAd?: boolean }> = [];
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

  const stickyOffersLayoutVersion =
    `${linhasGradeProdutos.length}:${filtrosVisiveis}:${alturaPainelFiltro}`;

  const existemMaisProdutos = quantidadeProdutosVisiveis < produtosOrdenados.length;

  const carregarMaisProdutos = useCallback(() => {
    setQuantidadeProdutosVisiveis((quantidadeAtual) =>
      Math.min(quantidadeAtual + PRODUTOS_POR_CARREGAMENTO, produtosOrdenados.length)
    );
  }, [produtosOrdenados.length]);

  const renderLinhaGrade = useCallback(
    ({ item }: { item: { key: string; produtos: ProdutoComEmpresa[]; isAd?: boolean } }) => {
      if (item.isAd) {
        return <AdCardLargo key={item.key} />;
      }

      return (
        <View key={item.key} style={styles.linhaGradeProdutos}>
          {item.produtos.map((produto) => (
            <View key={produto.id} style={styles.celulaGradeProduto}>
              {renderProduto(produto)}
            </View>
          ))}
        </View>
      );
    },
    [renderProduto]
  );

  const handleLogout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Erro ao fazer logout:", error);
      Alert.alert("Erro", "Nao foi possivel sair da conta.");
    }
  }, []);

  const handleMenuOpen = useCallback(() => {
    setDrawerMenuVisible(true);
  }, []);

  const handleMenuClose = useCallback(() => {
    setDrawerMenuVisible(false);
  }, []);

  const handleNavigateTo = useCallback(
    (path: string, requiresAuth: boolean) => {
      if (requiresAuth && !user) {
        Alert.alert("Login necessário", "Entre na sua conta para acessar esta área.");
        router.push("/(auth)/loginScreen");
        return;
      }

      router.push(path as any);
    },
    [user]
  );

  const handleBuscaPorVoz = useCallback(async () => {
    if (!speechRecognitionModule || Platform.OS === "web") {
      Alert.alert(
        "Indisponível",
        "A busca por voz está disponível apenas na versão instalada do aplicativo."
      );
      return;
    }

    if (isListening) {
      speechRecognitionModule.stop();
      return;
    }

    if (!speechRecognitionModule.isRecognitionAvailable()) {
      Alert.alert("Busca por voz", "O reconhecimento de voz não está disponível neste dispositivo.");
      return;
    }

    try {
      const permission = await speechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Permissão necessária",
          "Permita o acesso ao microfone para usar a busca por voz."
        );
        return;
      }

      speechRecognitionModule.start({
        lang: "pt-BR",
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
      });
    } catch {
      setIsListening(false);
      Alert.alert("Busca por voz", "Não foi possível iniciar o reconhecimento de voz.");
    }
  }, [isListening]);

  const handleBotaoFiltro = useCallback(() => {
    if (filtrosVisiveis && painelFiltroForaDaTela) {
      setMostrarFiltrosManual(true);
      listaRef.current?.scrollToOffset({ offset: 0, animated: true });
      return;
    }

    setMostrarFiltrosManual((prev) => !prev);
  }, [filtrosVisiveis, painelFiltroForaDaTela]);

  const atualizarVisibilidadeHeaderOfertas = useCallback(() => {
    const headerOffset = stickyOffersHeaderOffsetRef.current;
    const sectionEndOffset = stickyOffersSectionEndOffsetRef.current;
    const shouldShow =
      stickyOffersHeaderEnabledRef.current &&
      headerOffset !== null &&
      sectionEndOffset !== null &&
      scrollOffsetYRef.current >= headerOffset &&
      scrollOffsetYRef.current < sectionEndOffset;

    setStickyOffersHeaderVisible((visible) => (visible === shouldShow ? visible : shouldShow));
  }, []);

  const atualizarLimitesHeaderOfertas = useCallback(() => {
    const listTopScreenY = stickyOffersListTopScreenYRef.current;
    const headerScreenY = stickyOffersHeaderScreenYRef.current;
    const sectionBottomScreenY = stickyOffersSectionBottomScreenYRef.current;

    if (listTopScreenY === null || headerScreenY === null || sectionBottomScreenY === null) {
      return;
    }

    stickyOffersHeaderOffsetRef.current =
      scrollOffsetYRef.current + headerScreenY - listTopScreenY;
    stickyOffersSectionEndOffsetRef.current =
      scrollOffsetYRef.current + sectionBottomScreenY - listTopScreenY;
    atualizarVisibilidadeHeaderOfertas();
  }, [atualizarVisibilidadeHeaderOfertas]);

  const atualizarVisibilidadeHeaderDestaques = useCallback(() => {
    const headerOffset = stickyDestaquesHeaderOffsetRef.current;
    const sectionEndOffset = stickyDestaquesSectionEndOffsetRef.current;
    const shouldShow =
      stickyDestaquesHeaderEnabledRef.current &&
      headerOffset !== null &&
      sectionEndOffset !== null &&
      scrollOffsetYRef.current >= headerOffset &&
      scrollOffsetYRef.current < sectionEndOffset;

    setStickyDestaquesHeaderVisible((visible) => (visible === shouldShow ? visible : shouldShow));
  }, []);

  const atualizarLimitesHeaderDestaques = useCallback(() => {
    const listTopScreenY = stickyOffersListTopScreenYRef.current;
    const headerScreenY = stickyDestaquesHeaderScreenYRef.current;
    const sectionBottomScreenY = stickyDestaquesSectionBottomScreenYRef.current;

    if (listTopScreenY === null || headerScreenY === null || sectionBottomScreenY === null) {
      return;
    }

    stickyDestaquesHeaderOffsetRef.current =
      scrollOffsetYRef.current + headerScreenY - listTopScreenY;
    stickyDestaquesSectionEndOffsetRef.current =
      scrollOffsetYRef.current + sectionBottomScreenY - listTopScreenY;
    atualizarVisibilidadeHeaderDestaques();
  }, [atualizarVisibilidadeHeaderDestaques]);

  const handleStickyOffersHeaderChange = useCallback(
    (header: React.ReactNode | null) => {
      stickyOffersHeaderEnabledRef.current = header !== null;
      setStickyOffersHeader(header);

      if (!header) {
        stickyOffersHeaderScreenYRef.current = null;
        stickyOffersSectionBottomScreenYRef.current = null;
        stickyOffersHeaderOffsetRef.current = null;
        stickyOffersSectionEndOffsetRef.current = null;
        setStickyOffersHeaderVisible(false);
        return;
      }

      atualizarVisibilidadeHeaderOfertas();
    },
    [atualizarVisibilidadeHeaderOfertas]
  );

  const handleStickyOffersHeaderPosition = useCallback(
    (headerY: number, sectionBottomY: number) => {
      stickyOffersHeaderScreenYRef.current = headerY;
      stickyOffersSectionBottomScreenYRef.current = sectionBottomY;
      atualizarLimitesHeaderOfertas();
    },
    [atualizarLimitesHeaderOfertas]
  );

  const handleStickyDestaquesHeaderChange = useCallback(
    (header: React.ReactNode | null) => {
      stickyDestaquesHeaderEnabledRef.current = header !== null;
      setStickyDestaquesHeader(header);

      if (!header) {
        stickyDestaquesHeaderScreenYRef.current = null;
        stickyDestaquesSectionBottomScreenYRef.current = null;
        stickyDestaquesHeaderOffsetRef.current = null;
        stickyDestaquesSectionEndOffsetRef.current = null;
        setStickyDestaquesHeaderVisible(false);
        return;
      }

      atualizarVisibilidadeHeaderDestaques();
    },
    [atualizarVisibilidadeHeaderDestaques]
  );

  const handleStickyDestaquesHeaderPosition = useCallback(
    (headerY: number, sectionBottomY: number) => {
      stickyDestaquesHeaderScreenYRef.current = headerY;
      stickyDestaquesSectionBottomScreenYRef.current = sectionBottomY;
      atualizarLimitesHeaderDestaques();
    },
    [atualizarLimitesHeaderDestaques]
  );

  const handleListaViewportLayout = useCallback(() => {
    listaViewportRef.current?.measureInWindow((_x, y) => {
      stickyOffersListTopScreenYRef.current = y;
      atualizarLimitesHeaderOfertas();
      atualizarLimitesHeaderDestaques();
    });
  }, [atualizarLimitesHeaderDestaques, atualizarLimitesHeaderOfertas]);

  const handleScrollLista = useCallback(
    (event: any) => {
      const offsetY = event.nativeEvent.contentOffset.y ?? 0;
      scrollOffsetYRef.current = offsetY;
      atualizarVisibilidadeHeaderOfertas();
      atualizarVisibilidadeHeaderDestaques();

      if (!filtrosVisiveis) {
        if (!painelFiltroForaDaTelaRef.current) {
          painelFiltroForaDaTelaRef.current = true;
          setPainelFiltroForaDaTela(true);
        }
        return;
      }

      const limiteSaida = Math.max(alturaPainelFiltro - 12, 24);
      const foraDaTela = offsetY > limiteSaida;

      if (foraDaTela !== painelFiltroForaDaTelaRef.current) {
        painelFiltroForaDaTelaRef.current = foraDaTela;
        setPainelFiltroForaDaTela(foraDaTela);
      }
    },
    [
      atualizarVisibilidadeHeaderDestaques,
      atualizarVisibilidadeHeaderOfertas,
      filtrosVisiveis,
      alturaPainelFiltro,
    ]
  );

  return (
    <View style={styles.background}>
      <AppHeader
        user={user}
        paddingTop={Math.max(insets.top, 8)}
        onMenuOpen={handleMenuOpen}
        onLogout={handleLogout}
      />
      <DrawerMenu
        visible={drawerMenuVisible}
        onClose={handleMenuClose}
        user={user}
        onLogout={handleLogout}
        navigateTo={handleNavigateTo}
      />
      <View style={styles.container}>
        <View style={styles.topBarContainer}>
          <View style={styles.buscaOverlayContainer}>
            <View style={styles.buscaBar}>
              <View style={styles.buscaInputWrapper}>
                <Feather
                  name="search"
                  size={18}
                  color={BRAND_COLORS.textMuted}
                  style={styles.searchIcon}
                />
                <TextInput
                  style={[styles.inputBuscaOverlay, termoBusca.length > 0 && styles.inputBuscaComLimpar]}
                  placeholder="Busque produtos ou serviços..."
                  value={termoBusca}
                  onChangeText={setTermoBusca}
                  placeholderTextColor={BRAND_COLORS.textMuted}
                />
                {termoBusca.length > 0 && (
                  <TouchableOpacity
                    style={styles.clearButton}
                    onPress={() => setTermoBusca("")}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Limpar busca"
                  >
                    <Feather name="x-circle" size={18} color={BRAND_COLORS.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                style={[styles.botaoVoz, isListening && styles.botaoVozAtivo]}
                onPress={handleBuscaPorVoz}
                activeOpacity={0.8}
                accessibilityLabel={isListening ? "Parar busca por voz" : "Iniciar busca por voz"}
              >
                <Feather
                  name={isListening ? "mic-off" : "mic"}
                  size={18}
                  color={isListening ? BRAND_COLORS.white : BRAND_COLORS.primaryDark}
                />
              </TouchableOpacity>

              {mostrarBotaoFiltro && (
                <TouchableOpacity
                  style={[
                    styles.botaoVoz,
                    styles.botaoFiltros,
                    filtrosVisiveis && styles.botaoFiltrosAtivo,
                  ]}
                  onPress={handleBotaoFiltro}
                  activeOpacity={0.8}
                >
                  <Feather
                    name="sliders"
                    size={18}
                    color={filtrosVisiveis ? BRAND_COLORS.white : BRAND_COLORS.primaryDark}
                  />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {loadingInicial ? (
          <ActivityIndicator size="large" color={BRAND_COLORS.primary} style={{ marginTop: 30 }} />
        ) : (
          <View
            ref={listaViewportRef}
            style={styles.listaViewport}
            onLayout={handleListaViewportLayout}
          >
            <FlatList
              ref={listaRef}
              data={linhasGradeProdutos}
              keyExtractor={(item) => item.key}
              renderItem={renderLinhaGrade}
              ListFooterComponent={
                <View style={styles.rodapeProdutos}>
                  {produtosVisiveis.length > 0 && existemMaisProdutos && (
                    <TouchableOpacity
                      style={styles.verMaisButton}
                      onPress={carregarMaisProdutos}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.verMaisButtonText}>Ver mais</Text>
                    </TouchableOpacity>
                  )}

                  <OfertasWebSection
                    key="ofertas-web-section"
                    termoBusca={termoBusca}
                    categoriaSelecionada={categoriaSelecionada}
                    userLocation={userLocation}
                    ordenarPorPreco={ordenarPorPreco}
                    ordenacaoManual={ordenacaoManual}
                    onVerNoMapa={handleVerNoMapaWeb}
                    onReivindicarLoja={handleReivindicarLoja}
                    onStickyHeaderChange={handleStickyOffersHeaderChange}
                    onStickyHeaderPosition={handleStickyOffersHeaderPosition}
                    stickyLayoutVersion={stickyOffersLayoutVersion}
                  />

                  {produtosVisiveis.length > 0 && (
                    <EmpresasDestaque empresas={empresas} onEmpresaPress={handleAbrirEmpresa} />
                  )}
                </View>
              }
              style={styles.productList}
              contentContainerStyle={styles.flatListContent}
              onScroll={handleScrollLista}
              scrollEventThrottle={24}
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                <>
                  {filtrosVisiveis && (
                    <View
                      style={styles.filtrosPanel}
                      onLayout={(event) => {
                        const novaAltura = event.nativeEvent.layout.height;
                        if (novaAltura !== alturaPainelFiltro) {
                          setAlturaPainelFiltro(novaAltura);
                        }
                      }}
                    >
                    {/* Ordenação */}
                    <View style={styles.ordenacaoContainer}>
                      <Text style={{ color: "#063494", fontWeight: "bold" }}>Ordenar por:</Text>
                      <Text
                        style={[
                          styles.ordenacaoText,
                          !ordenarPorPreco && styles.ordenacaoTextActive,
                        ]}
                      >
                        Proximidade
                      </Text>
                      <Switch
                        value={ordenarPorPreco}
                        onValueChange={(v) => {
                          setOrdenarPorPreco(v);
                          setOrdenacaoManual(true);
                        }}
                        thumbColor={BRAND_COLORS.white}
                        trackColor={{ false: BRAND_COLORS.border, true: BRAND_COLORS.border }}
                      />
                      <Text
                        style={[
                          styles.ordenacaoText,
                          ordenarPorPreco && styles.ordenacaoTextActive,
                        ]}
                      >
                        Menor Preço
                      </Text>
                    </View>

                    {/* Categorias */}
                    <View style={styles.categoriasContainer}>
                      <View style={styles.categoriasScrollWrapper}>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.categoriasGrid}
                          scrollEventThrottle={16}
                          onScroll={(event) => {
                            const scrollX = event.nativeEvent.contentOffset.x;
                            categoriasScrollXRef.current = scrollX;
                            atualizarDicasCategorias(
                              scrollX,
                              larguraConteudoCategorias,
                              larguraViewportCategorias
                            );
                          }}
                          onLayout={(event) => {
                            const largura = event.nativeEvent.layout.width;
                            setLarguraViewportCategorias(largura);
                            atualizarDicasCategorias(
                              categoriasScrollXRef.current,
                              larguraConteudoCategorias,
                              largura
                            );
                          }}
                          onContentSizeChange={(contentWidth) => {
                            setLarguraConteudoCategorias(contentWidth);
                            atualizarDicasCategorias(
                              categoriasScrollXRef.current,
                              contentWidth,
                              larguraViewportCategorias
                            );
                          }}
                        >
                          {categorias.map((cat) => (
                            <View key={cat.nome} style={styles.categoriaItem}>
                              <TouchableOpacity
                                style={[
                                  styles.categoriaBotaoRedondo,
                                  categoriaSelecionada === cat.nome &&
                                  styles.categoriaBotaoSelecionado,
                                ]}
                                onPress={() =>
                                  setCategoriaSelecionada(
                                    cat.nome === categoriaSelecionada ? null : cat.nome
                                  )
                                }
                              >
                                <Image
                                  source={categoriaImagens[cat.nome]}
                                  style={styles.categoriaImagem}
                                  resizeMode="contain"
                                />
                              </TouchableOpacity>
                              <Text
                                style={[
                                  styles.categoriaLegenda,
                                  categoriaSelecionada === cat.nome &&
                                  styles.categoriaLegendaSelecionada,
                                ]}
                              >
                                {cat.nome}
                              </Text>
                              {categoriaSelecionada === cat.nome && (
                                <View style={styles.categoriaSelecionadaIndicador} />
                              )}
                            </View>
                          ))}
                        </ScrollView>

                        {mostrarDicaEsquerda && (
                          <View
                            pointerEvents="none"
                            style={[styles.categoriaHintSide, styles.categoriaHintLeft]}
                          >
                            <LinearGradient
                              colors={["rgba(248, 250, 255, 0.96)", "rgba(248, 250, 255, 0)"]}
                              start={{ x: 0, y: 0.5 }}
                              end={{ x: 1, y: 0.5 }}
                              style={styles.categoriaFade}
                            />
                            <View style={styles.categoriaArrowBubble}>
                              <Feather
                                name="chevron-left"
                                size={14}
                                color={BRAND_COLORS.primaryDark}
                              />
                            </View>
                          </View>
                        )}

                        {mostrarDicaDireita && (
                          <View
                            pointerEvents="none"
                            style={[styles.categoriaHintSide, styles.categoriaHintRight]}
                          >
                            <LinearGradient
                              colors={["rgba(248, 250, 255, 0)", "rgba(248, 250, 255, 0.96)"]}
                              start={{ x: 0, y: 0.5 }}
                              end={{ x: 1, y: 0.5 }}
                              style={styles.categoriaFade}
                            />
                            <View style={styles.categoriaArrowBubble}>
                              <Feather
                                name="chevron-right"
                                size={14}
                                color={BRAND_COLORS.primaryDark}
                              />
                            </View>
                          </View>
                        )}
                      </View>
                    </View>
                    </View>
                  )}

                  <DestaquesNoticias
                    produtos={produtosDestaqueNoticias}
                    onProdutoPress={handleDestaquePress}
                    onVerNoMapa={handleDestaqueVerNoMapa}
                    onInstagram={openInstagramProfile}
                    onWhatsApp={openWhatsApp}
                    userLocation={userLocation}
                    onStickyHeaderChange={handleStickyDestaquesHeaderChange}
                    onStickyHeaderPosition={handleStickyDestaquesHeaderPosition}
                    stickyLayoutVersion={destaquesStickyLayoutVersion}
                  />
                  <Text style={styles.listTitle}>{tituloDaLista}</Text>
                </>
              }
              ListEmptyComponent={
                <View>
                  <Text style={styles.mensagemNenhumResultado}>
                    Nenhum produto cadastrado diretamente por lojas parceiras.
                  </Text>
                </View>
              }
            />
            {stickyDestaquesHeaderVisible && stickyDestaquesHeader && (
              <View
                pointerEvents="box-none"
                style={styles.stickyDestaquesHeaderContainer}
              >
                {stickyDestaquesHeader}
              </View>
            )}
            {stickyOffersHeaderVisible && stickyOffersHeader && (
              <View
                pointerEvents="box-none"
                style={styles.stickyOffersHeaderContainer}
              >
                {stickyOffersHeader}
              </View>
            )}
          </View>
        )}

        {/* Mapa */}
        {mostrarMapa && mapRegion && userLocation && (
          <View style={styles.mapOverlayContainer}>
            <View style={styles.mapDisplayBox}>
              <MapView style={styles.mapViewStyle} region={mapRegion} ref={mapRef}>
                <Marker coordinate={userLocation}>
                  <View style={styles.myLocationMarker}>
                    <Text style={styles.myLocationMarkerText}>EU</Text>
                  </View>
                </Marker>
                {selectedLocation && (
                  <Marker
                    coordinate={{
                      latitude: selectedLocation.latitude,
                      longitude: selectedLocation.longitude,
                    }}
                    pinColor="red"
                  />
                )}
              </MapView>
              <TouchableOpacity
                style={styles.closeMapButtonOverlay}
                onPress={() => setMostrarMapa(false)}
              >
                <Feather name="x" size={24} color={BRAND_COLORS.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.externalMapButton}
                onPress={() =>
                  openExternalMap(
                    selectedLocation.latitude,
                    selectedLocation.longitude,
                    selectedLocation.nome
                  )
                }
              >
                <Text style={styles.externalMapButtonText}>Abrir Rota</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Modal de Detalhes do Produto */}
        {imagemModalVisivel && produtoModalAtualizado && (
          <ProductDetailsModal
            visible={imagemModalVisivel}
            onClose={() => {
              setImagemModalVisivel(false);
              setProdutoModal(null);
            }}
            onCardLayout={(event) => {
              const { width: modalWidth, height: modalHeight } = event.nativeEvent.layout;
              setModalDimensoes((dimensoesAtuais) =>
                dimensoesAtuais.width === modalWidth && dimensoesAtuais.height === modalHeight
                  ? dimensoesAtuais
                  : { width: modalWidth, height: modalHeight }
              );
            }}
            onImageLoad={handleImagemModalCarregada}
            imageUrl={imagemModalUrl}
            imageHeight={imagemModalAltura}
            title={produtoModalAtualizado.descricao}
            price={produtoModalAtualizado.preco}
            imageOverlay={
              <View style={styles.modalVoteActions}>
                <TouchableOpacity
                  style={[styles.modalVoteButton, styles.modalActionLike]}
                  onPress={() => votarProduto(produtoModalAtualizado.id, "like")}
                  accessibilityLabel="Curtir produto"
                >
                  <Feather name="thumbs-up" size={18} color={BRAND_COLORS.white} />
                  <Text style={styles.modalActionText}>({produtoModalAtualizado.like || 0})</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalVoteButton, styles.modalActionUnlike]}
                  onPress={() => votarProduto(produtoModalAtualizado.id, "unlike")}
                  accessibilityLabel="Nao curtir produto"
                >
                  <Feather name="thumbs-down" size={18} color={BRAND_COLORS.white} />
                  <Text style={styles.modalActionText}>({produtoModalAtualizado.unlike || 0})</Text>
                </TouchableOpacity>
              </View>
            }
            footer={
              <View style={styles.modalActions}>
                {getProdutoLocation(produtoModalAtualizado) && (
                  <TouchableOpacity
                    style={styles.modalAction}
                    onPress={() => handleVerNoMapaViaModal(produtoModalAtualizado)}
                  >
                    <Feather name="map-pin" size={18} color={BRAND_COLORS.white} />
                    <Text style={styles.modalActionText}>Mapa</Text>
                  </TouchableOpacity>
                )}
                {empresas[produtoModalAtualizado.empresaId]?.instagram && (
                  <TouchableOpacity
                    style={[styles.modalAction, styles.modalActionInstagram]}
                    onPress={() =>
                      openInstagramProfile(empresas[produtoModalAtualizado.empresaId].instagram)
                    }
                  >
                    <Feather name="instagram" size={18} color={BRAND_COLORS.white} />
                    <Text style={styles.modalActionText}>Instagram</Text>
                  </TouchableOpacity>
                )}
                {empresas[produtoModalAtualizado.empresaId]?.telefone && (
                  <TouchableOpacity
                    style={[styles.modalAction, styles.modalActionWhatsApp]}
                    onPress={() =>
                      openWhatsApp(
                        empresas[produtoModalAtualizado.empresaId].telefone,
                        `Vi esse anuncio no app TaNoPreco e gostaria de saber mais sobre: ${produtoModalAtualizado.descricao}.`
                      )
                    }
                  >
                    <Feather name="message-circle" size={18} color={BRAND_COLORS.white} />
                    <Text style={styles.modalActionText}>WhatsApp</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.modalAction, styles.modalActionEmpresa]}
                  onPress={() => handleVerMaisProdutosDaEmpresaViaModal(produtoModalAtualizado)}
                >
                  <Feather name="grid" size={18} color={BRAND_COLORS.white} />
                  <Text style={styles.modalActionText}>Ver mais produtos dessa empresa</Text>
                </TouchableOpacity>
              </View>
            }
          >
            {produtoModalAtualizado.categoria && (
              <Text style={styles.modalMeta}>Categoria: {produtoModalAtualizado.categoria}</Text>
            )}

            {produtoModalAtualizado.palavrasChave && (
              <Text style={styles.modalMeta}>
                Palavras-chave: {produtoModalAtualizado.palavrasChave}
              </Text>
            )}

            {produtoModalAtualizado.dataFinalOferta && (
              <Text style={styles.modalMeta}>
                Validade: {produtoModalAtualizado.dataFinalOferta}
              </Text>
            )}

            {produtoModalAtualizado.enquantoDurarEstoque && (
              <Text style={styles.modalMeta}>Oferta valida enquanto durar o estoque</Text>
            )}

            {produtoModalAtualizado.empresaId &&
              empresas[produtoModalAtualizado.empresaId]?.nomeEmpresa && (
                <View style={styles.modalCompanyRow}>
                  <Text style={styles.modalMeta}>
                    Empresa: {empresas[produtoModalAtualizado.empresaId].nomeEmpresa}
                  </Text>
                  {empresas[produtoModalAtualizado.empresaId].verificado === true && (
                    <CompanyVerifiedBadge />
                  )}
                </View>
              )}

            {(() => {
              const location = getProdutoLocation(produtoModalAtualizado);
              const distanciaModal =
                userLocation && location
                  ? calcularDistancia(userLocation, {
                    latitude: location.latitude,
                    longitude: location.longitude,
                  })
                  : null;
              if (!location) return null;
              return (
                <>
                  {distanciaModal !== null && (
                    <Text style={styles.modalMeta}>Distancia: {distanciaModal.toFixed(1)} km</Text>
                  )}
                  <Text style={styles.modalMeta}>
                    Localizacao: {location.isProdutoLocation ? "do produto" : "da empresa"}
                  </Text>
                  <Text style={styles.modalMeta}>
                    Coordenadas: {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
                  </Text>
                </>
              );
            })()}
          </ProductDetailsModal>
        )}

        <EmpresaDetalhesModal
          visible={!!empresaDetalhesSelecionada}
          empresa={empresaDetalhesSelecionada}
          produtos={produtosDaEmpresaSelecionada}
          userLocation={userLocation}
          deviceId={deviceId}
          onClose={handleFecharEmpresaDetalhes}
          votarProduto={votarProduto}
          handleVerNoMapa={handleVerNoMapa}
          openInstagramProfile={openInstagramProfile}
          openWhatsApp={openWhatsApp}
          onProdutoPress={handleImagePress}
        />
      </View>
    </View>
  );
}

// ----------------------------------------------------
// 3. ESTILOS
// ----------------------------------------------------

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: BRAND_COLORS.surfaceSoft },
  container: { flex: 1 },
  listaViewport: {
    flex: 1,
    position: "relative",
  },
  stickyOffersHeaderContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 8,
  },
  stickyDestaquesHeaderContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 8,
  },
  topBarContainer: {
    backgroundColor: "transparent",
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    paddingTop: 5,
    paddingBottom: 8,
    elevation: 0,
    zIndex: 10,
  },
  inputBuscaComLimpar: {
    paddingRight: 38,
  },
  clearButton: {
    position: "absolute",
    right: 12,
    zIndex: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  buscaOverlayContainer: {
    justifyContent: "center",
    alignItems: "center",
    width: "100%",
    paddingHorizontal: 10,
  },
  buscaBar: {
    width: "95%",
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
  },
  buscaInputWrapper: {
    flex: 1,
    position: "relative",
    justifyContent: "center",
  },
  inputBuscaOverlay: {
    width: "100%",
    fontSize: 16,
    color: BRAND_COLORS.text,
    backgroundColor: BRAND_COLORS.surface,
    borderRadius: 25,
    paddingLeft: 42,
    paddingRight: 12,
    height: 40,
    elevation: 2,
  },
  searchIcon: {
    position: "absolute",
    left: 14,
    zIndex: 2,
  },
  botaoVoz: {
    width: 38,
    height: 38,
    borderRadius: 19,
    marginLeft: 8,
    backgroundColor: "rgba(255,255,255,0.96)",
    justifyContent: "center",
    alignItems: "center",
    elevation: 2,
  },
  botaoVozAtivo: {
    backgroundColor: BRAND_COLORS.primary,
  },
  botaoFiltros: {
    marginLeft: 8,
  },
  botaoFiltrosAtivo: {
    backgroundColor: BRAND_COLORS.primary,
  },
  filtrosPanel: {
    borderRadius: 12,
    marginHorizontal: 10,
  },
  ordenacaoContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  ordenacaoText: {
    marginHorizontal: 5,
    color: BRAND_COLORS.textMuted,
    fontSize: 12,
  },
  ordenacaoTextActive: {
    fontWeight: "bold",
    color: BRAND_COLORS.primaryDark,
    textDecorationLine: "underline",
  },
  categoriasContainer: {
    width: "100%",
    backgroundColor: "#9ac7ff",
    borderRadius: 20,
  },
  categoriasScrollWrapper: {
    position: "relative",
  },
  categoriasGrid: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 2,
    paddingTop: 10,
    gap: 2,
  },
  categoriaItem: {
    alignItems: "center",
    justifyContent: "flex-start",
    width: 60,
  },
  categoriaBotaoRedondo: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 2,
  },
  categoriaBotaoSelecionado: {
    backgroundColor: "rgba(10, 79, 203, 0.16)",
    borderWidth: 2,
    borderColor: BRAND_COLORS.primaryDark,
  },
  categoriaImagem: {
    width: 28,
    height: 28,
  },
  categoriaLegenda: {
    fontSize: 9,
    color: BRAND_COLORS.shadow,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 12,
  },
  categoriaLegendaSelecionada: {
    color: BRAND_COLORS.primaryDark,
    fontWeight: "800",
    backgroundColor: "rgba(10, 79, 203, 0.1)",
    paddingHorizontal: 3,
    borderRadius: 4,
  },
  categoriaSelecionadaIndicador: {
    marginTop: 2,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: BRAND_COLORS.primaryDark,
  },
  categoriaHintSide: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 38,
    justifyContent: "center",
    zIndex: 4,
  },
  categoriaHintLeft: {
    left: 0,
    alignItems: "flex-start",
  },
  categoriaHintRight: {
    right: 0,
    alignItems: "flex-end",
  },
  categoriaFade: {
    ...StyleSheet.absoluteFillObject,
  },
  categoriaArrowBubble: {
    marginHorizontal: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: BRAND_COLORS.border,
    justifyContent: "center",
    alignItems: "center",
  },
  listTitle: {
    marginHorizontal: 12,
    marginBottom: 8,
    marginTop: 20,
    color: "#063494",
    fontSize: 18,
    fontWeight: "800",
  },
  productList: { flex: 1 },
  flatListContent: {
    paddingHorizontal: CARD_MARGIN,
    paddingBottom: 12,
  },
  rodapeProdutos: {
    paddingTop: 4,
    paddingBottom: 12,
  },
  verMaisButton: {
    minHeight: 46,
    marginTop: 4,
    borderRadius: 10,
    backgroundColor: BRAND_COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  verMaisButtonText: {
    color: BRAND_COLORS.white,
    fontSize: 14,
    fontWeight: "800",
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
  mapOverlayContainer: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: BRAND_COLORS.overlayStrong,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
  },
  mapDisplayBox: {
    width: "90%",
    height: "70%",
    backgroundColor: BRAND_COLORS.surface,
    borderRadius: 15,
    overflow: "hidden",
    elevation: 10,
    padding: 5,
    justifyContent: "space-between",
  },
  mapViewStyle: { flex: 1, borderRadius: 10, marginBottom: 10 },
  closeMapButtonOverlay: {
    position: "absolute",
    top: 10,
    right: 10,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    padding: 8,
    borderRadius: 20,
    elevation: 12,
    zIndex: 10,
    borderWidth: 1,
    borderColor: BRAND_COLORS.border,
  },
  externalMapButton: {
    backgroundColor: BRAND_COLORS.success,
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 8,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 5,
    alignSelf: "center",
    width: "95%",
  },
  externalMapButtonText: { color: BRAND_COLORS.white, fontWeight: "bold", fontSize: 14 },
  myLocationMarker: {
    backgroundColor: BRAND_COLORS.primary,
    padding: 6,
    borderRadius: 15,
    width: 30,
    height: 30,
    justifyContent: "center",
    alignItems: "center",
    borderColor: BRAND_COLORS.white,
    borderWidth: 1.5,
  },
  myLocationMarkerText: { color: BRAND_COLORS.white, fontWeight: "bold", fontSize: 10 },
  modalVoteActions: {
    position: "absolute",
    left: 10,
    top: 10,
    flexDirection: "row",
    gap: 8,
  },
  modalVoteButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  modalMeta: {
    fontSize: 12,
    color: BRAND_COLORS.textMuted,
    marginBottom: 6,
  },
  modalCompanyRow: {
    alignItems: "center",
    flexDirection: "row",
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: BRAND_COLORS.border,
    backgroundColor: BRAND_COLORS.white,
    gap: 10,
  },
  modalAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BRAND_COLORS.primary,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 14,
    minWidth: 96,
  },
  modalActionInstagram: {
    backgroundColor: "#E1306C",
  },
  modalActionLike: {
    backgroundColor: BRAND_COLORS.success,
  },
  modalActionUnlike: {
    backgroundColor: "#C0392B",
  },
  modalActionWhatsApp: {
    backgroundColor: "#25D366",
  },
  modalActionEmpresa: {
    backgroundColor: BRAND_COLORS.primaryDark,
  },
  modalActionText: {
    color: BRAND_COLORS.white,
    fontWeight: "700",
    marginLeft: 6,
    fontSize: 12,
  },
});