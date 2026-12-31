import { useState, useCallback } from "react";
import { Toaster } from "@/components/ui/sonner";
import SplashScreen from "@/components/SplashScreen";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OfflineIndicator } from "@/components/OfflineIndicator";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import DashboardLayout from "./components/DashboardLayout";
import Home from "./pages/Home";
import UsersPage from "./pages/UsersPage";
import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Collaborators from "./pages/Collaborators";
import UniformReport from "./pages/UniformReport";
import AttendanceList from "./pages/AttendanceList";
import Landing from "./pages/Landing";
import SectorsEquipment from "./pages/SectorsEquipment";
import AccessControl from "./pages/AccessControl";
import ModulosPage from "./pages/ModulosPage";
import CargoControl from "./pages/CargoControl";
import MachineHoursPage from "./pages/MachineHoursPage";
import EquipmentHistoryPage from "./pages/EquipmentHistoryPage";
import VehicleControlPage from "./pages/VehicleControlPage";
import PartsPage from "./pages/PartsPage";
import StockPage from "./pages/StockPage";
import ClientsPage from "./pages/ClientsPage";
import ClientPortal from "./pages/ClientPortal";
import CollaboratorDetail from "./pages/CollaboratorDetail";
import EquipmentDetail from "./pages/EquipmentDetail";
import GpsTrackingPage from "./pages/GpsTrackingPage";
import ChainsawModule from "./pages/ChainsawModule";
import ExtraExpenses from "./pages/ExtraExpenses";
import MeusGastosPage from "./pages/MeusGastosPage";
import MinhasTarefasPage from "./pages/MinhasTarefasPage";
import TarefasEquipePage from "./pages/TarefasEquipePage";
import FinancialModule from "./pages/FinancialModule";
import PayrollPage from "./pages/PayrollPage";
import GpsLocationsPage from "./pages/GpsLocationsPage";
import ReplantingPage from "./pages/ReplantingPage";
import CompraMatosPage from "./pages/CompraMatosPage";
import ClientPaymentsPage from "./pages/ClientPaymentsPage";
import DriverCargoView from "./pages/DriverCargoView";
import ExecutiveDashboard from "./pages/ExecutiveDashboard";
import BuyerClientsPage from "./pages/BuyerClientsPage";
import FreightPage from "./pages/FreightPage";
import FuelSuppliersPage from "./pages/FuelSuppliersPage";
import FuelReportsPage from "./pages/FuelReportsPage";
import FuelInvoicesPage from "./pages/FuelInvoicesPage";
import DestinationReportPage from "./pages/DestinationReportPage";
import FinancialDashboard from "./pages/FinancialDashboard";
import ThirdPartyReport from "./pages/ThirdPartyReport";
import ThirdPartyContractorsPage from "./pages/ThirdPartyContractorsPage";
import PurchaseRequestsPage from "./pages/PurchaseRequestsPage";
import PurchaseRequestDetailPage from "./pages/PurchaseRequestDetailPage";
import SuppliersPage from "./pages/SuppliersPage";
import QuotationsPage from "./pages/QuotationsPage";
import FreightCyclesPage from "./pages/FreightCyclesPage";
import InvoiceControlPage from "./pages/InvoiceControlPage";
import PublicQuotationPage from "./pages/PublicQuotationPage";
import PublicCargoNFUpload from "./pages/PublicCargoNFUpload";
import PublicResponseReviewPage from "./pages/PublicResponseReviewPage";
import ThirdPartyPage from "./pages/ThirdPartyPage";
import AuditDataPage from "./pages/AuditDataPage";
import GeofencesPage from "./pages/GeofencesPage";
import FreightTripsPage from "./pages/FreightTripsPage";
import FinancialConsolidatedPage from "./pages/FinancialConsolidatedPage";
import FiscalNotesPage from "./pages/FiscalNotesPage";
import ContasAReceberPage from "./pages/ContasAReceberPage";
import ContasAPagarPage from "./pages/ContasAPagarPage";
import NotasCompraPage from "./pages/NotasCompraPage";
import ExtratoMovimentacoesPage from "./pages/ExtratoMovimentacoesPage";
import FluxoCaixaPage from "./pages/FluxoCaixaPage";
// import FinancialRealDashboard from "./pages/FinancialRealDashboard"; // desativado até a página ser finalizada
import WeeklyGoals from "./pages/WeeklyGoals";
import WeeklyGoalDetail from "./pages/WeeklyGoalDetail";
import NotificationSettings from "./pages/NotificationSettings";
import { registerAllOfflineHandlers } from "@/lib/offlineSync";

// Registrar handlers de sincronização offline uma única vez ao carregar o app
registerAllOfflineHandlers();

// Wrapper que aplica DashboardLayout a páginas protegidas
function WithLayout({ component: Component }: { component: React.ComponentType }) {
  return (
    <DashboardLayout>
      <Component />
    </DashboardLayout>
  );
}

function Router() {
  return (
    <Switch>
      {/* Rotas públicas — sem DashboardLayout */}
      <Route path={"/"} component={Landing} />
      <Route path={"/login"} component={Login} />
      <Route path={"/forgot-password"} component={ForgotPassword} />
      <Route path={"/reset-password"} component={ResetPassword} />
      <Route path={"/client-portal"} component={ClientPortal} />

      {/* Rotas protegidas — com DashboardLayout centralizado */}
      <Route path={"/app"}>
        {() => <WithLayout component={Home} />}
      </Route>
      <Route path={"/colaboradores"}>
        {() => <WithLayout component={Collaborators} />}
      </Route>
      <Route path={"/uniformes"}>
        {() => <WithLayout component={UniformReport} />}
      </Route>
      <Route path={"/colaboradores/:id"}>
        {() => <WithLayout component={CollaboratorDetail} />}
      </Route>
      <Route path={"/equipamento/:id"}>
        {() => <WithLayout component={EquipmentDetail} />}
      </Route>
      <Route path={"/presencas"}>
        {() => <WithLayout component={AttendanceList} />}
      </Route>
      <Route path={"/setores"}>
        {() => <WithLayout component={SectorsEquipment} />}
      </Route>
      <Route path={"/modulos"}>
        {() => <WithLayout component={ModulosPage} />}
      </Route>
      <Route path={"/controle-acesso"}>
        {() => <WithLayout component={AccessControl} />}
      </Route>
      <Route path={"/cargas"}>
        {() => <WithLayout component={CargoControl} />}
      </Route>
      <Route path={"/maquinas"}>
        {() => <WithLayout component={MachineHoursPage} />}
      </Route>
      <Route path={"/historico-equipamentos"}>
        {() => <WithLayout component={EquipmentHistoryPage} />}
      </Route>
      <Route path={"/veiculos"}>
        {() => <WithLayout component={VehicleControlPage} />}
      </Route>
      <Route path={"/estoque"}>
        {() => <WithLayout component={StockPage} />}
      </Route>
      <Route path={"/pecas"}>
        {() => <WithLayout component={PartsPage} />}
      </Route>
      <Route path={"/clientes"}>
        {() => <WithLayout component={ClientsPage} />}
      </Route>
      <Route path={"/usuarios"}>
        {() => <WithLayout component={UsersPage} />}
      </Route>
      <Route path={"/rastreamento-gps"}>
        {() => <WithLayout component={GpsTrackingPage} />}
      </Route>
      <Route path={"/motosserras"}>
        {() => <WithLayout component={ChainsawModule} />}
      </Route>
      <Route path={"/tarefas"}>
        {() => <WithLayout component={MinhasTarefasPage} />}
      </Route>
      <Route path={"/tarefas-equipe"}>
        {() => <WithLayout component={TarefasEquipePage} />}
      </Route>
      <Route path={"/meus-gastos"}>
        {() => <WithLayout component={MeusGastosPage} />}
      </Route>
      <Route path={"/gastos-extras"}>
        {() => <WithLayout component={ExtraExpenses} />}
      </Route>
      <Route path={"/financeiro"}>
        {() => <WithLayout component={FinancialModule} />}
      </Route>
      <Route path={"/folha-pagamento"}>
        {() => <WithLayout component={PayrollPage} />}
      </Route>
      <Route path={"/locais-gps"}>
        {() => <WithLayout component={GpsLocationsPage} />}
      </Route>
      <Route path={"/compra-matos"}>
        {() => <WithLayout component={CompraMatosPage} />}
      </Route>
      <Route path={"/replantios"}>
        {() => <WithLayout component={ReplantingPage} />}
      </Route>
      <Route path={"/pagamentos-clientes"}>
        {() => <WithLayout component={ClientPaymentsPage} />}
      </Route>
      <Route path={"/motorista"}>
        {() => <WithLayout component={DriverCargoView} />}
      </Route>
      <Route path={"/dashboard-executivo"}>
        {() => <WithLayout component={ExecutiveDashboard} />}
      </Route>
      <Route path={"/compradores"}>
        {() => <WithLayout component={BuyerClientsPage} />}
      </Route>
      <Route path={"/fretes"}>
        {() => <WithLayout component={FreightPage} />}
      </Route>
      <Route path={"/fornecedores-combustivel"}>
        {() => <WithLayout component={FuelSuppliersPage} />}
      </Route>
      <Route path={"/relatorios-combustivel"}>
        {() => <WithLayout component={FuelReportsPage} />}
      </Route>
      <Route path={"/contas-pagar-combustivel"}>
        {() => <WithLayout component={FuelInvoicesPage} />}
      </Route>
      <Route path={"/relatorio-destinos"}>
        {() => <WithLayout component={DestinationReportPage} />}
      </Route>
      <Route path={"/dashboard-financeiro"}>
        {() => <WithLayout component={FinancialDashboard} />}
      </Route>
      <Route path={"/corte-terceirizado"}>
        {() => <WithLayout component={ThirdPartyReport} />}
      </Route>
      <Route path={"/terceirizados"}>
        {() => <WithLayout component={ThirdPartyContractorsPage} />}
      </Route>
      <Route path={"/notas-compra"}>
        {() => <WithLayout component={NotasCompraPage} />}
      </Route>
      <Route path={"/compras"}>
        {() => <WithLayout component={PurchaseRequestsPage} />}
      </Route>
      <Route path={"/compras/:id"}>
        {() => <WithLayout component={PurchaseRequestDetailPage} />}
      </Route>
      <Route path={"/fornecedores"}>
        {() => <WithLayout component={SuppliersPage} />}
      </Route>
      <Route path={"/orcamentos"}>
        {() => <WithLayout component={QuotationsPage} />}
      </Route>
      <Route path={"/ciclos-frete"}>
        {() => <WithLayout component={FreightCyclesPage} />}
      </Route>
      <Route path={"/conferencia-notas"}>
        {() => <WithLayout component={InvoiceControlPage} />}
      </Route>
      <Route path={"/controle-notas"}>
        {() => <WithLayout component={FiscalNotesPage} />}
      </Route>

      <Route path={"/caminhoes-terceirizados"}>
        {() => <WithLayout component={ThirdPartyPage} />}
      </Route>
      <Route path={"/auditoria-dados"}>
        {() => <WithLayout component={AuditDataPage} />}
      </Route>
      <Route path={"/config-notificacoes"}>
        {() => <WithLayout component={NotificationSettings} />}
      </Route>
      <Route path={"/porteiras-virtuais"}>
        {() => <WithLayout component={GeofencesPage} />}
      </Route>
      <Route path={"/fretes-gps"}>
        {() => <WithLayout component={FreightTripsPage} />}
      </Route>
      <Route path={"/relatorio-consolidado"}>
        {() => <WithLayout component={FinancialConsolidatedPage} />}
      </Route>
      <Route path={"/contas-a-receber"}>
        {() => <WithLayout component={ContasAReceberPage} />}
      </Route>
      <Route path={"/contas-a-pagar"}>
        {() => <WithLayout component={ContasAPagarPage} />}
      </Route>
      <Route path={"/extrato-movimentacoes"}>
        {() => <WithLayout component={ExtratoMovimentacoesPage} />}
      </Route>
      <Route path={"/metas-semanais"}>
        {() => <WithLayout component={WeeklyGoals} />}
      </Route>
      <Route path={"/metas-semanais/:id"}>
        {() => <WithLayout component={WeeklyGoalDetail} />}
      </Route>
      {/* Dashboard Financeiro Real: rota desativada até a página ser finalizada
      <Route path={"/dashboard-financeiro-real"}>
        {() => <WithLayout component={FinancialRealDashboard} />}
      </Route>
      */}
      <Route path={"/fluxo-de-caixa"}>
        {() => <WithLayout component={FluxoCaixaPage} />}
      </Route>
      {/* Rota pública para fornecedores revisarem/editarem sua resposta (DEVE vir antes de /orcamento/:token) */}
      <Route path={"/orcamento/resposta/:responseToken"} component={PublicResponseReviewPage} />
      {/* Rota pública para fornecedores preencherem orçamento */}
      <Route path={"/orcamento/:token"} component={PublicQuotationPage} />
      {/* Rota pública para anexar a NF de uma carga específica (link enviado por WhatsApp) */}
      <Route path={"/nf-upload/:token"} component={PublicCargoNFUpload} />
      <Route path={"/404"} component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  // Show splash screen only when opened from PWA (standalone mode)
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const [showSplash, setShowSplash] = useState(isStandalone);
  const hideSplash = useCallback(() => setShowSplash(false), []);

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <OfflineIndicator />
          {showSplash && <SplashScreen onFinish={hideSplash} />}
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
