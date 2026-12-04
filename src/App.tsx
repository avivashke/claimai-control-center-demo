import React, { useState, useEffect, useMemo } from 'react';
import { Header, TabType } from './components/Header';
import { Overview } from './components/Overview';
import { ClientTable } from './components/CRM/ClientTable';
import { MyDay } from './components/CRM/MyDay';
import { ClientDrawer } from './components/CRM/ClientDrawer';
import { NewClientModal } from './components/CRM/NewClientModal';
import { ProductHub } from './components/Product/ProductHub';
import { TicketDrawer } from './components/Product/TicketDrawer';
import { NewTicketModal } from './components/Product/NewTicketModal';
import { CustomTableView } from './components/CustomTables/CustomTableView';
import { notifyClientCardClosed } from './utils/clientCardReturn';
import { AITableStudio } from './components/AITableStudio/AITableStudio';
import { AdminPortal } from './components/Admin/AdminPortal';
import { GoogleLoginModal } from './components/Auth/GoogleLoginModal';
import { DatabaseSettings } from './components/DatabaseSettings';
import { FloatingAIChat } from './components/AI/FloatingAIChat';
import { MeetingAlert } from './components/CRM/MeetingAlert';
import { AccessibilityWidget } from './components/Compliance/AccessibilityWidget';
import {
  ClaimAILegalDoc,
  LegalComplianceModal,
  PrivacyStorageBanner,
} from './components/Compliance/LegalCompliance';
import { 
  initDatabase, 
  getClients, 
  saveClient, 
  saveMultipleClients,
  getProductItems, 
  saveProductItem,
  getCustomTables,
  saveCustomTable,
  deleteCustomTable,
  deleteClient,
  deleteProductItem,
  getAppUsers,
  saveAppUser,
  deleteAppUser
} from './services/db';
import { 
  getCurrentUser, 
  setCurrentUser, 
  logoutUser, 
  hasPermission 
} from './services/authService';
import { Client, ProductItem, ProductStatus, CustomTable, AppUser, AppTheme } from './types';
import { ShieldCheck, Sparkles, CheckCircle2 } from 'lucide-react';
import { 
  triggerGoogleSheetsAutoSync, 
  pullFromGoogleSheetsWebhook, 
  getSheetsWebhookUrl 
} from './services/googleSheetsBackupService';
import { updateRowFromClient, findRowClientMatch } from './services/crossTableSync';
import { syncClientNotesHistoryFromSheet } from './services/notesHistorySyncService';
import { applyCrmNotesSnapshot } from './services/crmNotesSnapshotService';
import { appendNoteToSheets } from './services/notesHistorySyncService';
import { pullNotesFromCloud } from './services/cloudNotesService';

export const App: React.FC = () => {
  const [theme, setTheme] = useState<AppTheme>(() => {
    return (localStorage.getItem('claimai_theme') as AppTheme) || 'dark';
  });
  const [legalDoc, setLegalDoc] = useState<ClaimAILegalDoc>(null);
  const [a11yOpen, setA11yOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    localStorage.setItem('claimai_theme', theme);
  }, [theme]);

  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [clients, setClients] = useState<Client[]>([]);
  const [productItems, setProductItems] = useState<ProductItem[]>([]);
  const [customTables, setCustomTables] = useState<CustomTable[]>([]);
  const [selectedCustomTableId, setSelectedCustomTableId] = useState<string>('');
  const [users, setUsers] = useState<AppUser[]>([]);
  const [currentUser, setCurrentUserState] = useState<AppUser | null>(getCurrentUser());
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Search & Navigation
  const [searchQuery, setSearchQuery] = useState('');
  
  // Modals & Drawers
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<ProductItem | null>(null);
  const [isNewClientOpen, setIsNewClientOpen] = useState(false);
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(false);
  const [newTicketDefaultClient, setNewTicketDefaultClient] = useState('');

  // Initial Load - clients first for fast CRM tab open, rest in background
  const loadData = async () => {
    setIsLoading(true);
    // Load clients immediately without waiting for initDatabase (fast CRM open)
    const fetchedClients = await getClients();
    setClients(fetchedClients);
    setIsLoading(false);

    // Deep-link: automatically open client card if ?client=ID or ?clientId=ID is present in URL
    try {
      if (typeof window !== 'undefined' && window.location.search) {
        const urlParams = new URLSearchParams(window.location.search);
        const targetClientId = urlParams.get('client') || urlParams.get('clientId');
        if (targetClientId) {
          const match = fetchedClients.find(
            c => c.id === targetClientId || 
                 c.id.toLowerCase() === targetClientId.toLowerCase() ||
                 c.name.toLowerCase().includes(targetClientId.toLowerCase())
          );
          if (match) {
            setSelectedClient(match);
            setActiveTab('crm');
          }
        }
      }
    } catch (e) {
      console.warn('Error reading client deep-link from URL:', e);
    }
    // Initialize DB and load remaining data in background (non-blocking)
    initDatabase().then(() => {
      Promise.all([
        getProductItems(),
        getCustomTables(),
        getAppUsers()
      ]).then(([fetchedProducts, fetchedTables, fetchedUsers]) => {
        setProductItems(fetchedProducts);
        setCustomTables(fetchedTables);
        setUsers(fetchedUsers);
        if (fetchedTables.length > 0) {
          setSelectedCustomTableId(fetchedTables[0].id);
        }

        // רקע: משיכה מגוגל שיטס, ואחריה סנכרון הערות מייצוא גיליון «ראשי»
        (async () => {
          let mainDataChanged = false;

          if (getSheetsWebhookUrl()) {
            try {
              const res = await pullFromGoogleSheetsWebhook();
              const notesSync = await syncClientNotesHistoryFromSheet().catch(err => {
                console.warn('Notes history sync skipped:', err);
                return null;
              });
              mainDataChanged = Boolean(
                (res.success && (res.clientsUpdated || res.noCasesUpdated || res.productsUpdated)) ||
                (notesSync && (notesSync.updatedClients > 0 || notesSync.updatedTables > 0))
              );
            } catch (err) {
              console.warn('Background initial pull from Google Sheets skipped:', err);
            }
          }

          // הערות הלקוחות מייצוא הגיליון: טבלת ה-CRM + «דוח לקוחות ללא תיקים»
          const notesImport = await applyCrmNotesSnapshot().catch(err => {
            console.warn('CRM notes snapshot sync skipped:', err);
            return null;
          });

          // שחזור היסטוריית ההערות מהענן (Cloudflare KV) בכל טעינה
          pullNotesFromCloud().then((res: { updated: number; message: string }) => {
            if (res.updated > 0) {
              console.log(res.message);
              Promise.all([getClients(), getCustomTables()]).then(([reloaded, reloadedTables]) => {
                setClients(reloaded);
                setCustomTables(reloadedTables);
              });
            }
          }).catch((err: unknown) => console.warn('Cloud notes restore skipped:', err));

          if (mainDataChanged || (notesImport && (notesImport.updatedClients > 0 || notesImport.updatedRows > 0))) {
            Promise.all([getClients(), getProductItems(), getCustomTables()]).then(([reloadedClients, reloadedProducts, reloadedTables]) => {
              setClients(reloadedClients);
              setProductItems(reloadedProducts);
              setCustomTables(reloadedTables);
            });
          }
        })();
      });
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  // Permissions helpers
  const canEditCrm = Boolean(currentUser && (currentUser.role === 'admin' || currentUser.permissions?.canEditCrm));
  const canEditProduct = Boolean(currentUser && (currentUser.role === 'admin' || currentUser.permissions?.canEditProduct));
  const canEditTables = Boolean(currentUser && (currentUser.role === 'admin' || currentUser.permissions?.canEditTables));
  const canManageUsers = Boolean(currentUser && (currentUser.role === 'admin' || currentUser.permissions?.canManageUsers));

  // Handlers for Users & Auth
  const handleLogin = async (email: string, name?: string) => {
    // Local auth already sets currentUser in localStorage via localLogin
    const user = getCurrentUser();
    setCurrentUserState(user);
    const updatedUsers = await getAppUsers();
    setUsers(updatedUsers);
    setIsLoginModalOpen(false);
  };

  const handleSwitchUser = (user: AppUser) => {
    setCurrentUser(user);
    setCurrentUserState(user);
  };

  const handleLogout = () => {
    logoutUser();
    setCurrentUserState(null);
    setIsLoginModalOpen(true);
  };

  const handleSaveUser = async (user: AppUser) => {
    await saveAppUser(user);
    setUsers(prev => {
      const exists = prev.some(u => u.id === user.id);
      if (exists) return prev.map(u => u.id === user.id ? user : u);
      return [user, ...prev];
    });
    if (currentUser && currentUser.id === user.id) {
      setCurrentUserState(user);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    await deleteAppUser(userId);
    setUsers(prev => prev.filter(u => u.id !== userId));
  };

  // Handlers for CRM Clients
  const handleUpdateClientStatus = async (clientId: string, newStatus: string) => {
    if (!canEditCrm) return;
    const target = clients.find(c => c.id === clientId);
    if (!target) return;
    const updated = { 
      ...target, 
      status: newStatus, 
      statusSince: new Date().toISOString().slice(0, 10),
      updatedDate: new Date().toISOString().slice(0, 10)
    };
    await handleSaveClient(updated);
  };

  const handleUpdateClientBusinessType = async (clientId: string, newBusinessType: string) => {
    if (!canEditCrm) return;
    const target = clients.find(c => c.id === clientId);
    if (!target) return;
    const updated = { 
      ...target, 
      businessType: newBusinessType,
      updatedDate: new Date().toISOString().slice(0, 10)
    };
    await handleSaveClient(updated);
  };

  const handleToggleUrgent = async (clientId: string, isUrgent: boolean, newStatus?: string) => {
    if (!canEditCrm) return;
    const target = clients.find(c => c.id === clientId);
    if (!target) return;
    const updated: Client = {
      ...target,
      requiresAttention: isUrgent,
      status: (!isUrgent && target.status === 'Urgent') ? (newStatus || 'Follow-Up') : target.status,
      updatedDate: new Date().toISOString().slice(0, 10),
      updatedBy: currentUser?.name || 'משתמש מערכת'
    };
    await handleSaveClient(updated);
  };

  const handleSaveClient = async (updatedClient: Client) => {
    if (!canEditCrm) return;
    // זיהוי הערה חדשה: אם ההערה העליונה ב-lastNote שונתה — דוחפים אותה לגיליון «ראשי»
    setClients(prev => {
      const before = prev.find(c => c.id === updatedClient.id);
      if (before) {
        const oldTop = (before.lastNote || '').split('\n---\n')[0]?.trim() || '';
        const newTop = (updatedClient.lastNote || '').split('\n---\n')[0]?.trim() || '';
        if (newTop && newTop !== oldTop) {
          appendNoteToSheets(updatedClient, newTop).catch(err =>
            console.warn('Append note to sheets failed:', err)
          );
        }
      }
      return prev;
    });
    await saveClient(updatedClient);
    setClients(prev => {
      const exists = prev.some(c => c.id === updatedClient.id);
      if (exists) {
        return prev.map(c => c.id === updatedClient.id ? updatedClient : c);
      } else {
        return [updatedClient, ...prev];
      }
    });
    setSelectedClient(prev => (prev?.id === updatedClient.id ? updatedClient : prev));
    triggerGoogleSheetsAutoSync();

    // Also update any matching row in custom tables (e.g. "דוח לקוחות ללא תיקים")
    setCustomTables(prevTables => {
      let anyChanged = false;
      const nextTables = prevTables.map(tbl => {
        let tableChanged = false;
        const newRows = tbl.rows.map(row => {
          const match = findRowClientMatch(row, tbl.columns, [updatedClient]);
          if (row.id === updatedClient.id || match) {
            tableChanged = true;
            return updateRowFromClient(row, updatedClient, tbl.columns);
          }
          return row;
        });
        if (tableChanged) {
          anyChanged = true;
          const updatedTbl = { ...tbl, rows: newRows, updatedAt: new Date().toISOString().slice(0, 10) };
          saveCustomTable(updatedTbl).catch(console.error);
          return updatedTbl;
        }
        return tbl;
      });
      return anyChanged ? nextTables : prevTables;
    });
  };

  const handleAddClient = async (newClient: Client) => {
    if (!canEditCrm) return;
    await saveClient(newClient);
    setClients(prev => [newClient, ...prev]);
    setSelectedClient(newClient);
    triggerGoogleSheetsAutoSync();
  };

  const handleSyncCustomRowsToCrm = async (newLeads: Client[]) => {
    if (!canEditCrm) return;
    await saveMultipleClients(newLeads);
    setClients(prev => [...newLeads, ...prev]);
    triggerGoogleSheetsAutoSync();
  };

  // Handlers for Product Items
  const handleUpdateTicketStatus = async (ticketId: string, newStatus: ProductStatus) => {
    if (!canEditProduct) return;
    const target = productItems.find(p => p.id === ticketId);
    if (!target) return;
    const updated = { 
      ...target, 
      status: newStatus,
      completedDate: newStatus === 'Done' ? new Date().toISOString().slice(0, 10) : target.completedDate
    };
    await saveProductItem(updated);
    setProductItems(prev => prev.map(p => p.id === ticketId ? updated : p));
    if (selectedTicket?.id === ticketId) {
      setSelectedTicket(updated);
    }
    triggerGoogleSheetsAutoSync();
  };

  const handleSaveTicket = async (updatedTicket: ProductItem) => {
    if (!canEditProduct) return;
    await saveProductItem(updatedTicket);
    setProductItems(prev => prev.map(p => p.id === updatedTicket.id ? updatedTicket : p));
    setSelectedTicket(updatedTicket);
    triggerGoogleSheetsAutoSync();
  };

  const handleAddTicket = async (newTicket: ProductItem) => {
    if (!canEditProduct) return;
    await saveProductItem(newTicket);
    setProductItems(prev => [newTicket, ...prev]);
    setSelectedTicket(newTicket);
    triggerGoogleSheetsAutoSync();
  };

  const handleOpenNewTicketForClient = (client: Client) => {
    if (!canEditProduct) return;
    setNewTicketDefaultClient(client.company || client.name);
    setIsNewTicketOpen(true);
  };

  // Handlers for Custom Tables
  const handleTableCreated = async (newTable: CustomTable) => {
    if (!canEditTables) return;
    await saveCustomTable(newTable);
    setCustomTables(prev => [newTable, ...prev]);
    setSelectedCustomTableId(newTable.id);
    if (activeTab === 'ai_studio') {
      setActiveTab('crm');
    }
  };

  const handleUpdateTable = async (updatedTable: CustomTable) => {
    if (!canEditTables) return;
    await saveCustomTable(updatedTable);
    setCustomTables(prev => prev.map(t => t.id === updatedTable.id ? updatedTable : t));
    if (updatedTable.id === 'table-no-cases') {
      triggerGoogleSheetsAutoSync();
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    if (!canEditCrm) return;
    await deleteClient(clientId);
    setClients(prev => prev.filter(c => c.id !== clientId));
    setSelectedClient(prev => (prev?.id === clientId ? null : prev));
    triggerGoogleSheetsAutoSync();
  };

  // סגירת כרטיס לקוח: הטבלה חוזרת לשורה של אותו לקוח ומהבהבת עליה פעמיים
  const handleCloseClientCard = () => {
    const closingClientId = selectedClient?.id ?? null;
    setSelectedClient(null);
    notifyClientCardClosed(closingClientId);
  };

  const handleDeleteTicket = async (ticketId: string) => {
    if (!canEditProduct) return;
    await deleteProductItem(ticketId);
    setProductItems(prev => prev.filter(p => p.id !== ticketId));
    setSelectedTicket(prev => (prev?.id === ticketId ? null : prev));
    triggerGoogleSheetsAutoSync();
  };

  const handleDeleteTable = async (tableId: string) => {
    if (!canEditTables) return;
    await deleteCustomTable(tableId);
    setCustomTables(prev => prev.filter(t => t.id !== tableId));
    if (selectedCustomTableId === tableId) {
      const remaining = customTables.filter(t => t.id !== tableId);
      if (remaining.length > 0) {
        setSelectedCustomTableId(remaining[0].id);
      }
    }
  };

  // Calculate Next IDs
  const nextClientId = useMemo(() => {
    return `L${clients.length + 1}`;
  }, [clients]);

  const nextBugId = useMemo(() => {
    const bugs = productItems.filter(p => p.category === 'bug');
    const maxNum = bugs.reduce((max, b) => {
      const match = b.id.match(/\d+/);
      const num = match ? parseInt(match[0], 10) : 0;
      return num > max ? num : max;
    }, 0);
    return `FX-${(maxNum + 1).toString().padStart(3, '0')}`;
  }, [productItems]);

  const nextRoadmapId = useMemo(() => {
    const rm = productItems.filter(p => p.category === 'roadmap');
    const maxNum = rm.reduce((max, r) => {
      const match = r.id.match(/\d+/);
      const num = match ? parseInt(match[0], 10) : 0;
      return num > max ? num : max;
    }, 0);
    return `RM-${(maxNum + 1).toString().padStart(3, '0')}`;
  }, [productItems]);

  // Find linked tickets for a given client
  const getLinkedTicketsForClient = (client: Client | null): ProductItem[] => {
    if (!client) return [];
    return productItems.filter(ticket => {
      if (!ticket.client) return false;
      const clientName = (client.name || '').toLowerCase();
      const clientCompany = (client.company || '').toLowerCase();
      const ticketClient = ticket.client.toLowerCase();
      return (
        (clientCompany && ticketClient.includes(clientCompany)) ||
        (clientName && ticketClient.includes(clientName)) ||
        (clientCompany && clientCompany.includes(ticketClient)) ||
        (clientName && clientName.includes(ticketClient))
      );
    });
  };

  const attentionCount = useMemo(() => {
    return clients.filter(c => c.requiresAttention || c.status === 'Urgent').length;
  }, [clients]);

  // Unauthenticated screen: completely locks access until valid credentials are provided
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col items-center justify-center font-sans p-4 relative selection:bg-blue-600 selection:text-white" dir="rtl">
        <div className="absolute inset-0 bg-gradient-to-b from-blue-950/20 via-[#0b0f19] to-[#0b0f19] pointer-events-none" />
        <GoogleLoginModal
          isOpen={true}
          onLogin={handleLogin}
          availableUsers={users}
        />
      </div>
    );
  }

  return (
    <div style={{ backgroundColor: 'var(--bg-page)', color: 'var(--text-main)' }} className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white transition-colors" dir="rtl">
      <a href="#main-content" className="skip-link">
        דלג לתוכן הראשי
      </a>

      {/* Persistent Synthetic Data Legal Disclaimer */}
      <div role="note" aria-label="הבהרת הדגמה פומבית" className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-1.5 text-center text-[11px] font-semibold text-amber-200">
        סביבת הדגמה פומבית עם נתונים סינתטיים בלבד (ללא פרטי לקוחות אמיתיים) · נא לא להזין מידע אישי רגיש
      </div>
      
      {/* Top Sticky Header */}
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onNewClient={() => setIsNewClientOpen(true)}
        onNewTicket={() => {
          setNewTicketDefaultClient('');
          setIsNewTicketOpen(true);
        }}
        onOpenAiStudio={() => setActiveTab('ai_studio')}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        clientsCount={clients.length}
        productCount={productItems.length}
        customTablesCount={customTables.length}
        attentionCount={attentionCount}
        currentUser={currentUser}
        onOpenSwitchUser={() => setIsLoginModalOpen(true)}
        onLogout={handleLogout}
        theme={theme}
        onThemeChange={setTheme}
        clients={clients}
        productItems={productItems}
        customTables={customTables}
        onSelectClient={setSelectedClient}
        onSelectTicket={setSelectedTicket}
        onSelectTable={(tableId) => {
          setSelectedCustomTableId(tableId);
          setActiveTab('custom_tables');
        }}
      />

      {/* התראת פגישות מיומן Google — קופצת בכל מסך לפני פגישה */}
      <MeetingAlert onOpenCalendar={() => setActiveTab('myday')} />

      {/* Main Content Area */}
      <main id="main-content" tabIndex={-1} className="flex-1 max-w-[1920px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-6">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
            <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-sm font-semibold text-slate-400">טוען נתונים מהמאגר המקומי...</p>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <Overview
                clients={clients}
                productItems={productItems}
                onNavigateToTab={(tab) => {
                  if (tab === 'crm') setActiveTab('crm');
                  else if (tab === 'product') setActiveTab('product');
                  else if (tab === 'myday') setActiveTab('myday');
                }}
                onSelectClient={setSelectedClient}
                onSelectTicket={setSelectedTicket}
              />
            )}

            {activeTab === 'crm' && (
              <ClientTable
                clients={clients}
                onSelectClient={setSelectedClient}
                onUpdateClientStatus={handleUpdateClientStatus}
                onUpdateClientBusinessType={handleUpdateClientBusinessType}
                searchFilter={searchQuery}
                canEdit={canEditCrm}
                customTables={customTables}
                onTableCreated={handleTableCreated}
                onUpdateTable={handleUpdateTable}
                onDeleteTable={handleDeleteTable}
                onUpdateClient={handleSaveClient}
                onBatchUpdateClients={async (updatedClients) => {
                  await saveMultipleClients(updatedClients);
                  setClients(updatedClients);
                }}
                onOpenAiStudio={() => setActiveTab('ai_studio')}
                onDeleteClient={handleDeleteClient}
                onNewClient={() => setIsNewClientOpen(true)}
              />
            )}

            {activeTab === 'myday' && (
              <MyDay
                clients={clients}
                onSelectClient={setSelectedClient}
                onUpdateClientStatus={handleUpdateClientStatus}
                onToggleUrgent={handleToggleUrgent}
              />
            )}

            {activeTab === 'product' && (
              <ProductHub
                productItems={productItems}
                onSelectTicket={setSelectedTicket}
                onUpdateTicketStatus={handleUpdateTicketStatus}
                onNewTicket={() => {
                  setNewTicketDefaultClient('');
                  setIsNewTicketOpen(true);
                }}
                searchFilter={searchQuery}
                canEdit={canEditProduct}
                onDeleteTicket={handleDeleteTicket}
              />
            )}

            {activeTab === 'custom_tables' && (
              <CustomTableView
                tables={customTables}
                selectedTableId={selectedCustomTableId}
                onSelectTable={setSelectedCustomTableId}
                onOpenAiStudio={() => setActiveTab('ai_studio')}
                onUpdateTable={handleUpdateTable}
                onDeleteTable={handleDeleteTable}
                canEdit={canEditTables}
                clients={clients}
                onSelectClient={setSelectedClient}
                onUpdateClient={handleSaveClient}
                onBatchUpdateClients={async (updatedClients) => {
                  await saveMultipleClients(updatedClients);
                  setClients(updatedClients);
                }}
                onDeleteClient={handleDeleteClient}
              />
            )}

            {activeTab === 'ai_studio' && (
              <AITableStudio
                onTableCreated={handleTableCreated}
                onSyncToCrm={handleSyncCustomRowsToCrm}
                existingCrmLength={clients.length}
              />
            )}

            {activeTab === 'admin' && canManageUsers && (
              <AdminPortal
                users={users}
                currentUser={currentUser}
                onSaveUser={handleSaveUser}
                onDeleteUser={handleDeleteUser}
                onSwitchUser={handleSwitchUser}
                clients={clients}
                productItems={productItems}
              />
            )}

            {activeTab === 'database' && (
              <DatabaseSettings
                clientsCount={clients.length}
                productCount={productItems.length}
                onRefreshData={loadData}
              />
            )}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-900/60 py-4 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white">ClaimAI Control Center</span>
            <span>·</span>
            <span>פורטלים מותאמים עם Google Auth</span>
            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px]">
              <CheckCircle2 className="w-3 h-3" />
              Build Ready
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setA11yOpen(true)}
              className="underline hover:text-white transition-colors"
            >
              תפריט נגישות
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('accessibility')}
              className="underline hover:text-white transition-colors"
            >
              הצהרת נגישות (ת״י 5568)
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="underline hover:text-white transition-colors"
            >
              מדיניות פרטיות (תיקון 13)
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="underline hover:text-white transition-colors"
            >
              תנאי שימוש וגילוי הדגמה
            </button>
            {canManageUsers && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className="text-amber-400 hover:text-amber-300 font-semibold transition-colors"
              >
                פורטל אדמין
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('database')}
              className="hover:text-blue-400 transition-colors"
            >
              הגדרות מסד נתונים
            </button>
            <span className="font-mono text-slate-400">v1.3.0</span>
          </div>
        </div>
      </footer>

      {/* Drawers and Modals */}
      <ClientDrawer
        client={selectedClient}
        onClose={handleCloseClientCard}
        onSaveClient={handleSaveClient}
        linkedTickets={getLinkedTicketsForClient(selectedClient)}
        onOpenTicket={(ticket) => setSelectedTicket(ticket)}
        onNewTicketForClient={handleOpenNewTicketForClient}
        onAddTicket={handleAddTicket}
        nextBugId={nextBugId}
        nextRoadmapId={nextRoadmapId}
        canEdit={canEditCrm}
        canEditProduct={canEditProduct}
        currentUser={currentUser}
        allClients={clients}
        onDeleteClient={handleDeleteClient}
        onOpenClient={(client) => setSelectedClient(client)}
      />

      <TicketDrawer
        ticket={selectedTicket}
        onClose={() => setSelectedTicket(null)}
        onSaveTicket={handleSaveTicket}
        clients={clients}
        onOpenClientProfile={(c) => setSelectedClient(c)}
        currentUser={currentUser}
      />

      {canEditCrm && (
        <NewClientModal
          isOpen={isNewClientOpen}
          onClose={() => setIsNewClientOpen(false)}
          onAddClient={handleAddClient}
          nextId={nextClientId}
          currentUser={currentUser}
        />
      )}

      {canEditProduct && (
        <NewTicketModal
          isOpen={isNewTicketOpen}
          onClose={() => setIsNewTicketOpen(false)}
          onAddTicket={handleAddTicket}
          clients={clients}
          defaultClient={newTicketDefaultClient}
          nextBugId={nextBugId}
          nextRoadmapId={nextRoadmapId}
        />
      )}

      <GoogleLoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onLogin={handleLogin}
        availableUsers={users}
      />

      {/* Floating AI Copilot & Data Navigator */}
      <FloatingAIChat
        clients={clients}
        productItems={productItems}
        customTables={customTables}
        currentUser={currentUser}
        onSelectClient={(c) => setSelectedClient(c)}
        onSelectTicket={(t) => setSelectedTicket(t)}
        onNavigateTab={(tab) => setActiveTab(tab)}
      />

      <AccessibilityWidget
        externalOpen={a11yOpen}
        onExternalClose={() => setA11yOpen(false)}
        onOpenStatement={() => setLegalDoc('accessibility')}
      />
      <PrivacyStorageBanner onOpenPrivacy={() => setLegalDoc('privacy')} />
      <LegalComplianceModal doc={legalDoc} onClose={() => setLegalDoc(null)} />

    </div>
  );
};

export default App;
