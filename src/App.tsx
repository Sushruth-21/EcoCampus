import { useState, useEffect, useMemo } from 'react';
import { 
  ShoppingBag, 
  Search, 
  User, 
  TrendingUp, 
  MessageSquare, 
  LogOut, 
  LogIn, 
  Plus, 
  Trash2, 
  CheckCircle, 
  AlertCircle, 
  MapPin, 
  Calendar, 
  Camera, 
  FileText, 
  ShieldCheck, 
  Leaf, 
  Menu, 
  X,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Sparkles,
  Award,
  Zap,
  Settings,
  Download,
  Upload
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { 
  onAuthStateChanged, 
  User as FirebaseUser 
} from 'firebase/auth';
import { auth, signIn, signOut } from './lib/firebase';
import { UserProfile, Item, LostFound, Bid, Message, ChatMessage, Bond } from './types';
import { analyzeImage, calculateMeritScore, chatWithGemini } from './lib/gemini';
import { api } from './lib/api';
import { exportData } from './lib/export';
import AdminDashboard from './components/AdminDashboard';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { io, Socket } from 'socket.io-client';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Error Handling ---

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Components ---

export const Button = ({ 
  children, 
  className, 
  variant = 'primary', 
  size = 'md', 
  ...props 
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger', size?: 'sm' | 'md' | 'lg' }) => {
  const variants = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md',
    secondary: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-md',
    outline: 'border-2 border-indigo-600 text-indigo-600 hover:bg-indigo-50',
    ghost: 'text-gray-600 hover:bg-gray-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-md'
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-6 py-2.5',
    lg: 'px-8 py-3.5 text-lg font-semibold'
  };
  return (
    <button 
      className={cn('rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2', variants[variant], sizes[size], className)} 
      {...props}
    >
      {children}
    </button>
  );
};

export const Card = ({ children, className, hover = true, onClick }: { children: React.ReactNode, className?: string, hover?: boolean, onClick?: () => void }) => (
  <div 
    onClick={onClick}
    className={cn('bg-white border border-gray-100 rounded-2xl p-6 shadow-sm transition-all', hover && 'hover:shadow-xl hover:-translate-y-1', onClick && 'cursor-pointer', className)}
  >
    {children}
  </div>
);

export const Badge = ({ children, variant = 'indigo', className }: { children: React.ReactNode, variant?: 'indigo' | 'emerald' | 'rose' | 'amber', className?: string }) => {
  const variants = {
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-100',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    rose: 'bg-rose-50 text-rose-700 border-rose-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100'
  };
  return (
    <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-bold border uppercase tracking-wider', variants[variant], className)}>
      {children}
    </span>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<'home' | 'marketplace' | 'lostfound' | 'workspace' | 'investment' | 'support' | 'meetups' | 'admin' | 'chat'>('home');
  const [items, setItems] = useState<Item[]>([]);
  const [lostFound, setLostFound] = useState<LostFound[]>([]);
  const [bids, setBids] = useState<Bid[]>([]);
  const [cart, setItemCart] = useState<Item[]>([]);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [loginType, setLoginType] = useState<'student' | 'admin' | 'bidder' | null>('student');
  const [adminCreds, setAdminCreds] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [manualStudentCreds, setManualStudentCreds] = useState({ name: '', email: '', password: '' });
  const [socket, setSocket] = useState<Socket | null>(null);
  const [notifications, setNotifications] = useState<{ id: number, text: string }[]>([]);
  const [chatTarget, setChatTarget] = useState<{ id: number, name: string } | null>(null);

  // Socket Setup
  useEffect(() => {
    const newSocket = io();
    setSocket(newSocket);

    if (user) {
      newSocket.on(`notification_${user.id}`, (data: { text: string }) => {
        setNotifications(prev => [{ id: Date.now(), text: data.text }, ...prev]);
      });
    }

    return () => { 
      newSocket.off(`notification_${user?.id}`);
      newSocket.close(); 
    };
  }, [user]);

  // Auth & Profile Sync
  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      if (u) {
        try {
          const res = await api.syncStudent(u.displayName || 'Student', u.email || '', u.photoURL || undefined);
          if (res.success) {
            setUser(res.user);
            setLoginType('student');
          } else {
            setLoginError("Failed to sync student profile");
            signOut();
          }
        } catch (error) {
          setLoginError("Failed to connect to server");
          signOut();
        }
      } else if (loginType === 'student') {
        setUser(null);
        setLoginType('student');
      }
    });
  }, [loginType]);

  // Data Refresh
  useEffect(() => {
    if (!user) return;
    refreshData();
    const interval = setInterval(refreshData, 5000); // Poll for updates since we're not using real-time sockets yet
    return () => clearInterval(interval);
  }, [user]);

  const refreshData = async () => {
    if (!user) return;
    try {
      const [l, lost, found, b] = await Promise.all([
        api.getListings(),
        api.getLostItems(),
        api.getFoundItems(),
        user.role === 'student' ? api.getBids({ student_id: user.id }) : api.getBids({ bidder_id: user.id })
      ]);
      setItems(Array.isArray(l) ? l : []);
      setLostFound([...(Array.isArray(lost) ? lost : []), ...(Array.isArray(found) ? found : [])]);
      setBids(Array.isArray(b) ? b : []);
    } catch (error) {
      console.error("Failed to refresh data:", error);
    }
  };

  const handleStudentLogin = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      await signIn();
    } catch (error: any) {
      if (error.code === 'auth/popup-blocked') {
        setLoginError("Popup blocked! Please allow popups for this site in your browser settings.");
      } else if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-closed-by-user') {
        setLoginError("Login window was closed. Please try again.");
      } else if (error.message?.includes('INTERNAL ASSERTION FAILED')) {
        setLoginError("Auth session error. Please refresh the page and try again.");
      } else {
        setLoginError(error.message || "Failed to sign in with Google");
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleManualStudentLogin = async () => {
    const { email, password } = manualStudentCreds;
    if (!email || !password) {
      setLoginError("Email and Password are required");
      return;
    }
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await api.login('', password, 'student', email);
      if (res.success) {
        setUser(res.user);
        setLoginType('student');
      } else {
        setLoginError(res.message || "Invalid credentials");
      }
    } catch (error) {
      setLoginError("Server connection error");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleManualStudentRegister = async () => {
    const { name, email, password } = manualStudentCreds;
    if (!name || !email || !password) {
      setLoginError("Name, Email and Password are required");
      return;
    }
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await api.register(name, email, password);
      if (res.success) {
        setUser(res.user);
        setLoginType('student');
      } else {
        setLoginError(res.message || "Registration failed");
      }
    } catch (error) {
      setLoginError("Server connection error");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLogin = async () => {
    setLoginError(null);
    await signOut(); // Clear any existing Firebase session
    const res = await api.login(adminCreds.username, adminCreds.password, 'admin');
    if (res.success) {
      setUser(res.user);
      setLoginType('admin');
      setActiveTab('admin');
    } else {
      setLoginError("Invalid Admin Credentials");
    }
  };

  const handleBidderLogin = async (name: string) => {
    setLoginError(null);
    await signOut(); // Clear any existing Firebase session
    const res = await api.login(name, '', 'bidder');
    if (res.success) {
      setUser(res.user);
      setLoginType('bidder');
      setActiveTab('investment');
    } else {
      setLoginError("Failed to login as bidder");
    }
  };

  const calculateDiscountedPrice = (basePrice: number) => {
    if (!user || user.role !== 'student') return basePrice;
    let discount = 0;
    
    // Tier-based discount
    switch (user.tier) {
      case 'gold':
        discount = 0.20;
        break;
      case 'silver':
        discount = 0.10;
        break;
      case 'bronze':
        discount = 0.05;
        break;
      default:
        discount = 0;
    }
    
    return Math.round(basePrice * (1 - discount));
  };

  const cartTotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + calculateDiscountedPrice(item.price), 0);
  }, [cart, user]);

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <Card className="max-w-md w-full text-center space-y-8 p-12">
          <div className="w-24 h-24 bg-indigo-600 rounded-3xl mx-auto flex items-center justify-center shadow-2xl shadow-indigo-200 rotate-12">
            <Leaf className="text-white w-12 h-12 -rotate-12" />
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-black text-gray-900 tracking-tight">EcoCampus</h1>
            <p className="text-gray-500 font-medium">Campus Nexus Full-Stack Platform</p>
          </div>
          
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Select Login Type</p>
              <div className="grid grid-cols-3 gap-2 p-1 bg-gray-100 rounded-2xl">
                {['student', 'bidder', 'admin'].map(t => (
                  <button 
                    key={t}
                    onClick={() => setLoginType(t as any)}
                    className={cn(
                      "py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all border-2", 
                      loginType === t ? "bg-white text-indigo-600 shadow-sm border-indigo-600" : "text-gray-400 border-transparent"
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {loginType === 'student' && (
              <div className="space-y-4">
                <Button onClick={handleStudentLogin} className="w-full" size="lg" disabled={isLoggingIn}>
                  {isLoggingIn ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Connecting...
                    </div>
                  ) : (
                    <>
                      <LogIn className="w-5 h-5" />
                      Sign in with Google
                    </>
                  )}
                </Button>
                
                <div className="relative">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-gray-200"></span></div>
                  <div className="relative flex justify-center text-[10px] uppercase font-black text-gray-400 bg-white px-2">
                    Or {isRegistering ? 'Register' : 'Manual Login'}
                  </div>
                </div>

                <div className="space-y-2">
                  {isRegistering && (
                    <input 
                      placeholder="Full Name" 
                      className="w-full bg-gray-50 border-none rounded-xl px-4 py-3 text-sm font-bold"
                      value={manualStudentCreds.name}
                      onChange={e => setManualStudentCreds({...manualStudentCreds, name: e.target.value})}
                    />
                  )}
                  <input 
                    placeholder="Email Address" 
                    className="w-full bg-gray-50 border-none rounded-xl px-4 py-3 text-sm font-bold"
                    value={manualStudentCreds.email}
                    onChange={e => setManualStudentCreds({...manualStudentCreds, email: e.target.value})}
                  />
                  <input 
                    type="password"
                    placeholder="Password" 
                    className="w-full bg-gray-50 border-none rounded-xl px-4 py-3 text-sm font-bold"
                    value={manualStudentCreds.password}
                    onChange={e => setManualStudentCreds({...manualStudentCreds, password: e.target.value})}
                  />
                  <Button 
                    onClick={isRegistering ? handleManualStudentRegister : handleManualStudentLogin} 
                    variant="outline" 
                    className="w-full"
                    disabled={isLoggingIn}
                  >
                    {isRegistering ? 'Register & Login' : 'Login by Email'}
                  </Button>
                  <button 
                    onClick={() => { setIsRegistering(!isRegistering); setLoginError(null); }}
                    className="w-full text-[10px] font-black text-indigo-600 uppercase hover:underline"
                  >
                    {isRegistering ? 'Already have an account? Login' : 'New student? Register here'}
                  </button>
                </div>
              </div>
            )}

            {loginType === 'admin' && (
              <div className="space-y-4">
                <input 
                  placeholder="Username" 
                  className="w-full bg-gray-50 border-none rounded-xl px-4 py-3 text-sm font-bold"
                  value={adminCreds.username}
                  onChange={e => setAdminCreds({...adminCreds, username: e.target.value})}
                />
                <input 
                  type="password" 
                  placeholder="Password" 
                  className="w-full bg-gray-50 border-none rounded-xl px-4 py-3 text-sm font-bold"
                  value={adminCreds.password}
                  onChange={e => setAdminCreds({...adminCreds, password: e.target.value})}
                />
                <Button onClick={handleAdminLogin} className="w-full" size="lg">Admin Login</Button>
              </div>
            )}

            {loginType === 'bidder' && (
              <div className="space-y-4">
                <input 
                  placeholder="Bidder Name" 
                  className="w-full bg-gray-50 border-none rounded-xl px-4 py-3 text-sm font-bold"
                  onKeyDown={e => e.key === 'Enter' && handleBidderLogin((e.target as HTMLInputElement).value)}
                />
                <p className="text-[10px] text-gray-400 font-bold uppercase">Press Enter to Login as Bidder</p>
              </div>
            )}

            {loginError && (
              <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl flex items-center gap-2 text-rose-600 text-xs font-bold">
                <AlertCircle className="w-4 h-4" />
                {loginError}
              </div>
            )}

            {!loginType && <p className="text-sm text-gray-400 font-medium">Please select a login type above</p>}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-gray-900 font-sans">
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-xl border-b border-gray-100 px-4 md:px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => setActiveTab('home')}>
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-100">
              <Leaf className="text-white w-6 h-6" />
            </div>
            <span className="text-2xl font-black tracking-tighter text-indigo-900 hidden sm:block">EcoCampus</span>
          </div>

          <div className="hidden md:flex items-center gap-1 bg-gray-50 p-1 rounded-2xl border border-gray-100">
            {[
              { id: 'home', icon: Sparkles, label: 'Home', roles: ['student', 'bidder', 'admin'] },
              { id: 'marketplace', icon: ShoppingBag, label: 'Market', roles: ['student', 'admin'] },
              { id: 'lostfound', icon: Search, label: 'Lost & Found', roles: ['student', 'admin'] },
              { id: 'workspace', icon: Award, label: 'Workspace', roles: ['student'] },
              { id: 'investment', icon: TrendingUp, label: 'Invest', roles: ['student', 'bidder', 'admin'] },
              { id: 'meetups', icon: Calendar, label: 'Meetups', roles: ['student', 'admin'] },
              { id: 'chat', icon: MessageSquare, label: 'Chat', roles: ['student', 'admin'] },
              { id: 'admin', icon: Settings, label: 'Admin', roles: ['admin'] }
            ].filter(t => t.roles.includes(user.role)).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all',
                  activeTab === tab.id ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-indigo-600'
                )}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4">
            <button 
              className="md:hidden p-2 text-gray-500 hover:bg-gray-100 rounded-xl"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
            >
              {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
            {notifications.length > 0 && (
              <div className="relative group">
                <button className="p-2 bg-rose-50 text-rose-600 rounded-xl">
                  <AlertCircle className="w-5 h-5" />
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-rose-600 text-white text-[8px] font-black rounded-full flex items-center justify-center border-2 border-white">{notifications.length}</span>
                </button>
                <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-gray-100 p-4 hidden group-hover:block z-[100]">
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Notifications</h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {notifications.map(n => (
                      <div key={n.id} className="p-2 bg-gray-50 rounded-lg text-[10px] font-bold text-gray-700 leading-tight">
                        {n.text}
                      </div>
                    ))}
                  </div>
                  <button 
                    onClick={() => setNotifications([])}
                    className="w-full mt-3 text-[8px] font-black text-indigo-600 uppercase hover:underline"
                  >
                    Clear All
                  </button>
                </div>
              </div>
            )}
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-sm font-black text-gray-900">{user.name}</span>
              <Badge variant={user.role === 'admin' ? 'rose' : user.role === 'bidder' ? 'amber' : 'indigo'}>{user.role}</Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={() => { signOut(); setUser(null); setLoginType(null); }}>
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </nav>
      
      {/* Mobile Menu Overlay */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="md:hidden fixed inset-x-0 top-[73px] bg-white border-b border-gray-100 shadow-2xl z-[49] p-4 space-y-2"
          >
            {[
              { id: 'home', icon: Sparkles, label: 'Home', roles: ['student', 'bidder', 'admin'] },
              { id: 'marketplace', icon: ShoppingBag, label: 'Market', roles: ['student', 'admin'] },
              { id: 'lostfound', icon: Search, label: 'Lost & Found', roles: ['student', 'admin'] },
              { id: 'workspace', icon: Award, label: 'Workspace', roles: ['student'] },
              { id: 'investment', icon: TrendingUp, label: 'Invest', roles: ['student', 'bidder', 'admin'] },
              { id: 'meetups', icon: Calendar, label: 'Meetups', roles: ['student', 'admin'] },
              { id: 'chat', icon: MessageSquare, label: 'Chat', roles: ['student', 'admin'] },
              { id: 'admin', icon: Settings, label: 'Admin', roles: ['admin'] }
            ].filter(t => t.roles.includes(user.role)).map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as any);
                  setIsMenuOpen(false);
                }}
                className={cn(
                  'flex items-center gap-3 w-full px-4 py-3 rounded-xl text-sm font-bold transition-all',
                  activeTab === tab.id ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-50'
                )}
              >
                <tab.icon className="w-5 h-5" />
                {tab.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto p-4 md:p-8">
        <AnimatePresence mode="wait">
          {activeTab === 'home' && <HomeView profile={user} setActiveTab={setActiveTab} items={items} />}
          {activeTab === 'marketplace' && (
            <MarketplaceView 
              profile={user} 
              items={items} 
              cart={cart} 
              setCart={setItemCart} 
              calculateDiscountedPrice={calculateDiscountedPrice} 
              cartTotal={cartTotal} 
              refreshData={refreshData} 
              onEnquire={async (id, name, itemTitle) => { 
                if (!user) return;
                const conv = await api.getOrCreateConversation(user.id, id);
                setChatTarget({ id, name }); 
                setActiveTab('chat'); 
                if (socket) {
                  socket.emit('send_enquiry', {
                    sender_id: user.id,
                    sender_name: user.name,
                    receiver_id: id,
                    item_title: itemTitle
                  });
                }
              }} 
            />
          )}
          {activeTab === 'lostfound' && (
            <LostFoundView 
              profile={user} 
              lostFound={lostFound} 
              refreshData={refreshData} 
              onEnquire={async (id, name, itemTitle) => { 
                if (!user) return;
                const conv = await api.getOrCreateConversation(user.id, id);
                setChatTarget({ id, name }); 
                setActiveTab('chat'); 
                if (socket) {
                  socket.emit('send_enquiry', {
                    sender_id: user.id,
                    sender_name: user.name,
                    receiver_id: id,
                    item_title: itemTitle
                  });
                }
              }} 
            />
          )}
          {activeTab === 'workspace' && <WorkspaceView profile={user} setProfile={setUser} bids={bids} />}
          {activeTab === 'investment' && <InvestmentView profile={user} bids={bids} refreshData={refreshData} />}
          {activeTab === 'meetups' && <MeetupView profile={user} refreshData={refreshData} />}
          {activeTab === 'chat' && <ChatView profile={user} socket={socket} target={chatTarget} />}
          {activeTab === 'admin' && <AdminDashboard />}
        </AnimatePresence>
      </main>

      <ChatBot />
      {/* Footer */}
      <footer className="bg-white border-t border-gray-100 py-12 px-4 mt-20">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-12">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Leaf className="text-indigo-600 w-6 h-6" />
              <span className="text-xl font-black tracking-tighter text-indigo-900">EcoCampus</span>
            </div>
            <p className="text-sm text-gray-500 leading-relaxed">
              Empowering students through a circular economy and decentralized investment. 
              Reducing waste, building trust, and fostering academic excellence.
            </p>
          </div>
          <div className="space-y-4">
            <h4 className="text-sm font-black text-gray-900 uppercase tracking-widest">Quick Links</h4>
            <div className="grid grid-cols-2 gap-2">
              {['Marketplace', 'Lost & Found', 'Workspace', 'P2P Bidding', 'Support', 'Privacy'].map(link => (
                <a key={link} href="#" className="text-sm text-gray-500 hover:text-indigo-600 transition-colors">{link}</a>
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <h4 className="text-sm font-black text-gray-900 uppercase tracking-widest">Campus Stats</h4>
            <div className="flex gap-8">
              <div>
                <div className="text-2xl font-black text-indigo-600">1.2k+</div>
                <div className="text-[10px] font-bold text-gray-400 uppercase">Active Students</div>
              </div>
              <div>
                <div className="text-2xl font-black text-emerald-600">₹45k</div>
                <div className="text-[10px] font-bold text-gray-400 uppercase">Carbon Saved</div>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

// --- Views ---

function HomeView({ profile, setActiveTab, items }: { profile: UserProfile | null, setActiveTab: any, items: Item[] }) {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-12"
    >
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[2.5rem] bg-indigo-900 p-8 md:p-16 text-white">
        <div className="absolute top-0 right-0 w-1/2 h-full bg-gradient-to-l from-indigo-800/50 to-transparent pointer-events-none" />
        <div className="relative z-10 max-w-2xl space-y-8">
          <Badge variant="amber">Welcome Back, {profile?.name}</Badge>
          <h2 className="text-5xl md:text-7xl font-black leading-[0.9] tracking-tighter">
            Your Campus, <br />
            <span className="text-indigo-400">Decentralized.</span>
          </h2>
          <p className="text-lg text-indigo-100 font-medium max-w-md">
            Trade academic gear, track your merit score, and get invested in by the community.
          </p>
          <div className="flex flex-wrap gap-4">
            <Button size="lg" onClick={() => setActiveTab('marketplace')}>
              Explore Marketplace
              <ArrowRight className="w-5 h-5" />
            </Button>
            <Button variant="outline" size="lg" className="border-indigo-400 text-indigo-100 hover:bg-indigo-800" onClick={() => setActiveTab('workspace')}>
              View Workspace
            </Button>
          </div>
        </div>
        
        {/* Floating Stats */}
        <div className="absolute bottom-8 right-8 hidden lg:flex gap-4">
          <Card className="bg-white/10 backdrop-blur-md border-white/20 p-4 w-40" hover={false}>
            <div className="text-xs font-bold text-indigo-300 uppercase">Merit Score</div>
            <div className="text-3xl font-black">{profile?.meritScore || 0}</div>
          </Card>
          <Card className="bg-white/10 backdrop-blur-md border-white/20 p-4 w-40" hover={false}>
            <div className="text-xs font-bold text-indigo-300 uppercase">Rank</div>
            <div className="text-3xl font-black">#12</div>
          </Card>
        </div>
      </section>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="group cursor-pointer" onClick={() => setActiveTab('marketplace')}>
          <div className="w-12 h-12 bg-indigo-50 rounded-2xl flex items-center justify-center mb-6 group-hover:bg-indigo-600 transition-colors">
            <ShoppingBag className="text-indigo-600 group-hover:text-white transition-colors" />
          </div>
          <h3 className="text-xl font-black mb-2">Buy & Sell Gear</h3>
          <p className="text-sm text-gray-500">Trade textbooks, electronics, and more with merit-based discounts.</p>
        </Card>
        <Card className="group cursor-pointer" onClick={() => setActiveTab('lostfound')}>
          <div className="w-12 h-12 bg-emerald-50 rounded-2xl flex items-center justify-center mb-6 group-hover:bg-emerald-600 transition-colors">
            <Search className="text-emerald-600 group-hover:text-white transition-colors" />
          </div>
          <h3 className="text-xl font-black mb-2">Lost & Found</h3>
          <p className="text-sm text-gray-500">AI-powered matching for lost items on campus.</p>
        </Card>
        <Card className="group cursor-pointer" onClick={() => setActiveTab('investment')}>
          <div className="w-12 h-12 bg-amber-50 rounded-2xl flex items-center justify-center mb-6 group-hover:bg-amber-600 transition-colors">
            <TrendingUp className="text-amber-600 group-hover:text-white transition-colors" />
          </div>
          <h3 className="text-xl font-black mb-2">P2P Investment</h3>
          <p className="text-sm text-gray-500">Get funded by investors based on your academic potential.</p>
        </Card>
      </div>

      {/* Featured Items */}
      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="text-2xl font-black tracking-tight">New in Marketplace</h3>
          <Button variant="ghost" onClick={() => setActiveTab('marketplace')}>View All <ChevronRight className="w-4 h-4" /></Button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {items?.slice(0, 4).map(item => (
            <Card key={item.id} className="p-0 overflow-hidden">
              <img src={item.photo_url || 'https://picsum.photos/seed/item/400/300'} className="w-full aspect-square object-cover" alt={item.title} />
              <div className="p-4 space-y-2">
                <h4 className="font-bold text-sm truncate">{item.title}</h4>
                <div className="flex items-center justify-between">
                  <span className="text-indigo-600 font-black">₹{item.price}</span>
                  <Badge variant="emerald">New</Badge>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </motion.div>
  );
}

function MarketplaceView({ profile, items, cart, setCart, calculateDiscountedPrice, cartTotal, refreshData, onEnquire }: { profile: UserProfile | null, items: Item[], cart: Item[], setCart: any, calculateDiscountedPrice: any, cartTotal: number, refreshData: () => void, onEnquire: (userId: number, userName: string, itemTitle: string) => void }) {
  const [isAdding, setIsAdding] = useState(false);
  const [newItem, setNewItem] = useState({ title: '', description: '', price: 0, category: 'Books', condition: 'Good', photo_url: '' });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All Items');
  const [showBilling, setShowBilling] = useState(false);

  const filteredItems = useMemo(() => {
    if (!Array.isArray(items)) return [];
    if (selectedCategory === 'All Items') return items;
    return items.filter(item => item.category === selectedCategory);
  }, [items, selectedCategory]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsAnalyzing(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const base64 = (reader.result as string).split(',')[1];
        const analysis = await analyzeImage(base64);
        setNewItem(prev => ({ ...prev, ...analysis, photo_url: reader.result as string }));
      } catch (error) {
        console.error("Image upload analysis failed:", error);
      } finally {
        setIsAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddItem = async () => {
    if (!profile) return;
    await api.createListing({
      ...newItem,
      user_id: profile.id,
      is_donation: newItem.category === 'Donations'
    });
    setIsAdding(false);
    setNewItem({ title: '', description: '', price: 0, category: 'Books', condition: 'Good', photo_url: '' });
    refreshData();
  };

  const handleDownloadReceipt = () => {
    if (cart.length === 0) return;
    const receiptData = cart.map(item => ({
      Item: item.title,
      Category: item.category,
      'Original Price': `₹${item.price}`,
      'Discounted Price': `₹${calculateDiscountedPrice(item.price)}`
    }));
    
    // Add total row
    receiptData.push({
      Item: 'TOTAL',
      Category: '',
      'Original Price': '',
      'Discounted Price': `₹${cartTotal}`
    });

    exportData.toPDF(receiptData, `EcoCampus_Receipt_${Date.now()}`, 'EcoCampus Marketplace Receipt');
  };

  const handleDelete = async (id: number) => {
    await api.deleteListing(id);
    refreshData();
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="grid grid-cols-1 lg:grid-cols-4 gap-8"
    >
      {/* Sidebar Filters */}
      <div className="space-y-8">
        <div className="space-y-4">
          <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest">Categories</h3>
          <div className="space-y-2">
            {['All Items', 'Books', 'Electronics', 'Lab Gear', 'Stationery', 'Donations'].map(cat => (
              <button 
                key={cat} 
                onClick={() => setSelectedCategory(cat)}
                className={cn(
                  "w-full text-left px-4 py-2 rounded-xl text-sm font-bold transition-all",
                  selectedCategory === cat ? "bg-indigo-600 text-white shadow-lg shadow-indigo-100" : "text-gray-500 hover:bg-white hover:text-indigo-600"
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="lg:col-span-2 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-3xl font-black tracking-tight">Marketplace</h2>
          {profile?.role !== 'bidder' && (
            <Button onClick={() => setIsAdding(true)}>
              <Plus className="w-4 h-4" />
              Sell Item
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {filteredItems?.map(item => (
            <Card key={item.id} className="p-0 overflow-hidden flex flex-col">
              <div className="relative">
                <img src={item.photo_url || 'https://picsum.photos/seed/item/400/300'} className="w-full aspect-[4/3] object-cover" alt={item.title} />
                <div className="absolute top-3 right-3 flex gap-2">
                  <Badge variant="amber">₹{item.price}</Badge>
                  {(profile?.id === item.user_id || profile?.role === 'admin') && (
                    <button onClick={() => handleDelete(item.id)} className="bg-white/90 p-1.5 rounded-lg text-rose-600 hover:bg-rose-600 hover:text-white transition-all">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <h4 className="text-lg font-black text-indigo-900 leading-tight mb-1">{item.title}</h4>
                  <p className="text-xs text-gray-500 line-clamp-2">{item.description}</p>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-gray-400">
                    <span>Condition: {item.condition}</span>
                  </div>
                  <div className="flex items-center justify-between pt-4 border-t border-gray-50">
                    <div className="flex flex-col">
                      <span className="text-[10px] font-bold text-gray-400 uppercase">Your Price</span>
                      <span className="text-xl font-black text-indigo-600">₹{calculateDiscountedPrice(item.price)}</span>
                    </div>
                    <div className="flex gap-2">
                      {profile?.id !== item.user_id && (
                        <Button variant="outline" size="sm" onClick={() => onEnquire(item.user_id, item.owner_name || 'User', item.title)}>Enquire</Button>
                      )}
                      {profile?.role === 'student' && (
                        <Button size="sm" onClick={() => setCart([...cart, item])}>Add to Cart</Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Cart Sidebar */}
      <div className="space-y-6">
        <Card className="sticky top-24">
          <div className="flex items-center gap-2 mb-6">
            <ShoppingBag className="text-indigo-600 w-5 h-5" />
            <h3 className="text-lg font-black">Your Cart</h3>
          </div>
          
          <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2">
            {cart.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <ShoppingBag className="w-8 h-8 text-gray-200 mx-auto" />
                <p className="text-sm text-gray-400 font-bold">Cart is empty</p>
              </div>
            ) : (
              cart.map((item, idx) => (
                <div key={idx} className="flex items-center gap-3 group">
                  <img src={item.photo_url || 'https://picsum.photos/seed/item/100/100'} className="w-12 h-12 rounded-lg object-cover" alt="" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold truncate">{item.title}</div>
                    <div className="text-xs font-black text-indigo-600">₹{calculateDiscountedPrice(item.price)}</div>
                  </div>
                  <button 
                    onClick={() => setCart(cart.filter((_, i) => i !== idx))} 
                    className="p-2 text-gray-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all"
                    title="Remove from cart"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="mt-8 pt-6 border-t border-gray-100 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-gray-500">Subtotal</span>
              <span className="text-lg font-black">₹{cartTotal}</span>
            </div>
            <div className="bg-emerald-50 p-3 rounded-xl flex items-center gap-2">
              <Sparkles className="text-emerald-600 w-4 h-4" />
              <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-widest">
                {profile?.tier === 'gold' ? '20%' : profile?.tier === 'silver' ? '10%' : profile?.tier === 'bronze' ? '5%' : '0%'} Tier Discount Applied!
              </span>
            </div>
            <Button 
              className="w-full" 
              disabled={cart.length === 0}
              onClick={() => setShowBilling(true)}
            >
              Checkout
            </Button>
          </div>
        </Card>
      </div>

      {/* Billing/Receipt Modal */}
      <AnimatePresence>
        {showBilling && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-indigo-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2.5rem] p-8 max-w-md w-full shadow-2xl space-y-8 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-2 bg-indigo-600" />
              
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
                    <Leaf className="text-white w-5 h-5" />
                  </div>
                  <h3 className="text-xl font-black tracking-tight">EcoCampus Receipt</h3>
                </div>
                <button onClick={() => setShowBilling(false)} className="text-gray-400 hover:text-gray-600">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between text-xs font-bold text-gray-400 uppercase tracking-widest">
                  <span>Item</span>
                  <span>Price</span>
                </div>
                <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2">
                  {cart.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold">{item.title}</span>
                        <span className="text-[10px] text-gray-400 uppercase">{item.category}</span>
                      </div>
                      <span className="text-sm font-black text-indigo-600">₹{calculateDiscountedPrice(item.price)}</span>
                    </div>
                  ))}
                </div>
                
                <div className="pt-6 border-t border-dashed border-gray-200 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-bold text-gray-500">Subtotal</span>
                    <span className="text-sm font-bold">₹{cartTotal}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-bold text-gray-500">Tax (0%)</span>
                    <span className="text-sm font-bold">₹0</span>
                  </div>
                  <div className="flex justify-between items-center pt-3 border-t border-gray-100">
                    <span className="text-lg font-black">Total Amount</span>
                    <span className="text-2xl font-black text-indigo-600">₹{cartTotal}</span>
                  </div>
                </div>
              </div>

              <div className="bg-emerald-50 p-4 rounded-2xl space-y-2">
                <div className="flex items-center gap-2 text-emerald-700">
                  <Sparkles className="w-4 h-4" />
                  <span className="text-xs font-black uppercase tracking-widest">Sustainability Impact</span>
                </div>
                <p className="text-[10px] text-emerald-600 font-medium">
                  By purchasing second-hand, you've saved approximately {(cart.length * 2.5).toFixed(1)}kg of CO2 emissions!
                </p>
              </div>

              <div className="flex gap-4">
                <Button variant="outline" className="flex-1" onClick={handleDownloadReceipt}>
                  <Download className="w-4 h-4" />
                  Download Receipt
                </Button>
                <Button className="flex-1" size="lg" onClick={() => {
                  alert("Order placed successfully!");
                  setCart([]);
                  setShowBilling(false);
                }}>
                  Confirm & Pay
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Item Modal */}
      <AnimatePresence>
        {isAdding && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-indigo-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2.5rem] p-8 max-w-xl w-full shadow-2xl space-y-8"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-black tracking-tight">List New Item</h3>
                <button onClick={() => setIsAdding(false)}><X /></button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div className="aspect-square bg-gray-50 rounded-3xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center relative overflow-hidden group">
                    {newItem.photo_url ? (
                      <img src={newItem.photo_url} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <>
                        <Camera className="w-8 h-8 text-gray-300 mb-2" />
                        <span className="text-xs font-bold text-gray-400 uppercase">Upload Photo</span>
                      </>
                    )}
                    <input type="file" className="absolute inset-0 opacity-0 cursor-pointer" onChange={handleImageUpload} />
                    {isAnalyzing && (
                      <div className="absolute inset-0 bg-indigo-600/80 backdrop-blur-sm flex flex-col items-center justify-center text-white">
                        <Sparkles className="animate-pulse w-8 h-8 mb-2" />
                        <span className="text-xs font-bold uppercase tracking-widest">AI Analyzing...</span>
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-gray-400 font-bold uppercase text-center">Gemini AI will auto-tag your item</p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Title</label>
                    <input 
                      className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500" 
                      value={newItem.title}
                      onChange={e => setNewItem({ ...newItem, title: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Base Price (₹)</label>
                    <input 
                      type="number"
                      className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500" 
                      value={newItem.price}
                      onChange={e => setNewItem({ ...newItem, price: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Category</label>
                    <select 
                      className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500"
                      value={newItem.category}
                      onChange={e => setNewItem({ ...newItem, category: e.target.value })}
                    >
                      <option>Books</option>
                      <option>Electronics</option>
                      <option>Lab Gear</option>
                      <option>Stationery</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Description</label>
                <textarea 
                  className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500 h-24"
                  value={newItem.description}
                  onChange={e => setNewItem({ ...newItem, description: e.target.value })}
                />
              </div>

              <div className="flex gap-4">
                <Button variant="outline" className="flex-1" onClick={() => setIsAdding(false)}>Cancel</Button>
                <Button className="flex-1" onClick={handleAddItem}>List Item</Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ChatBot() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: "Hi! I'm your Campus Assistant. How can I help you today?" }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const userMsg = { role: 'user' as const, text: input };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);
    try {
      const response = await chatWithGemini([...messages, userMsg]);
      setMessages(prev => [...prev, { role: 'model', text: response }]);
    } catch (error) {
      setMessages(prev => [...prev, { role: 'model', text: "Sorry, I'm having trouble connecting right now." }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-[200]">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="bg-white rounded-[2rem] shadow-2xl w-80 h-[32rem] mb-4 flex flex-col overflow-hidden border border-indigo-50"
          >
            <div className="bg-indigo-600 p-6 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-black text-sm tracking-tight">Campus Bot</h4>
                  <p className="text-[10px] font-bold opacity-70">Always online</p>
                </div>
              </div>
              <button onClick={() => setIsOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-gray-50/50">
              {messages?.map((msg, i) => (
                <div key={i} className={cn("flex", msg.role === 'user' ? "justify-end" : "justify-start")}>
                  <div className={cn(
                    "max-w-[80%] px-4 py-2.5 rounded-2xl text-sm font-medium shadow-sm",
                    msg.role === 'user' ? "bg-indigo-600 text-white rounded-tr-none" : "bg-white text-indigo-900 rounded-tl-none"
                  )}>
                    {msg.text}
                  </div>
                </div>
              ))}
              {isLoading && (
                <div className="flex justify-start">
                  <div className="bg-white px-4 py-2.5 rounded-2xl rounded-tl-none shadow-sm flex gap-1">
                    <div className="w-1.5 h-1.5 bg-indigo-200 rounded-full animate-bounce" />
                    <div className="w-1.5 h-1.5 bg-indigo-200 rounded-full animate-bounce [animation-delay:0.2s]" />
                    <div className="w-1.5 h-1.5 bg-indigo-200 rounded-full animate-bounce [animation-delay:0.4s]" />
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-white border-t border-gray-100">
              <div className="flex gap-2">
                <input
                  className="flex-1 bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500"
                  placeholder="Ask anything..."
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSend()}
                />
                <Button size="sm" className="rounded-xl px-3" onClick={handleSend}>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-14 h-14 bg-indigo-600 text-white rounded-full shadow-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition-all"
      >
        {isOpen ? <X className="w-6 h-6" /> : <MessageSquare className="w-6 h-6" />}
      </button>
    </div>
  );
}
function ChatView({ profile, socket, target }: { profile: UserProfile | null, socket: Socket | null, target: { id: number, name: string } | null }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [chatType, setChatType] = useState<'global' | 'direct'>(target ? 'direct' : 'global');
  const [directTarget, setDirectTarget] = useState<{ id: number, name: string } | null>(target);
  const [conversations, setConversations] = useState<any[]>([]);

  const roomId = useMemo(() => {
    if (!profile || !directTarget) return null;
    const ids = [profile.id, directTarget.id].sort();
    return `room_${ids[0]}_${ids[1]}`;
  }, [profile, directTarget]);

  useEffect(() => {
    if (profile) {
      api.getConversations(profile.id).then(setConversations);
    }
  }, [profile]);

  useEffect(() => {
    if (!socket) return;

    if (chatType === 'global') {
      api.getGlobalMessages().then(setMessages);
      socket.on('receive_global_message', (msg: ChatMessage) => {
        setMessages(prev => [...prev, msg]);
      });
    } else if (roomId) {
      socket.emit('join_room', roomId);
      api.getRoomMessages(roomId).then(setMessages);
      socket.on('receive_message', (msg: ChatMessage) => {
        if (msg.room_id === roomId) {
          setMessages(prev => [...prev, msg]);
        }
      });
    }

    return () => {
      socket.off('receive_global_message');
      socket.off('receive_message');
    };
  }, [socket, chatType, roomId]);

  const handleSend = () => {
    if (!input.trim() || !profile || !socket) return;

    if (chatType === 'global') {
      socket.emit('send_global_message', {
        sender_id: profile.id,
        sender_name: profile.name,
        content: input
      });
    } else if (roomId && directTarget) {
      socket.emit('send_message', {
        sender_id: profile.id,
        receiver_id: directTarget.id,
        room_id: roomId,
        content: input
      });
    }
    setInput('');
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex h-[calc(100vh-12rem)] bg-white rounded-[2.5rem] shadow-xl overflow-hidden border border-gray-100"
    >
      {/* Conversations Sidebar */}
      <div className="w-80 border-r border-gray-100 flex flex-col bg-gray-50/30">
        <div className="p-6 border-b border-gray-100 bg-white">
          <h3 className="text-sm font-black text-gray-900 uppercase tracking-widest">Conversations</h3>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <button 
            onClick={() => setChatType('global')}
            className={cn(
              "w-full flex items-center gap-3 p-4 rounded-2xl transition-all",
              chatType === 'global' ? "bg-indigo-600 text-white shadow-lg shadow-indigo-100" : "hover:bg-white text-gray-600"
            )}
          >
            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", chatType === 'global' ? "bg-white/20" : "bg-indigo-50")}>
              <Sparkles className={cn("w-5 h-5", chatType === 'global' ? "text-white" : "text-indigo-600")} />
            </div>
            <div className="text-left">
              <div className="text-sm font-black">Global Chat</div>
              <div className="text-[10px] opacity-70 font-bold">Campus-wide</div>
            </div>
          </button>

          <div className="pt-4 pb-2">
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-4">Private Chats</p>
          </div>

          {conversations.map(conv => {
            const otherUser = conv.user_a === profile?.id 
              ? { id: conv.user_b, name: conv.user_b_name }
              : { id: conv.user_a, name: conv.user_a_name };
            
            const isActive = chatType === 'direct' && directTarget?.id === otherUser.id;

            return (
              <button 
                key={conv.id}
                onClick={() => {
                  setDirectTarget(otherUser);
                  setChatType('direct');
                }}
                className={cn(
                  "w-full flex items-center gap-3 p-4 rounded-2xl transition-all",
                  isActive ? "bg-emerald-600 text-white shadow-lg shadow-emerald-100" : "hover:bg-white text-gray-600"
                )}
              >
                <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center font-black", isActive ? "bg-white/20" : "bg-emerald-50 text-emerald-600")}>
                  {otherUser.name[0]}
                </div>
                <div className="text-left min-w-0">
                  <div className="text-sm font-black truncate">{otherUser.name}</div>
                  {conv.listing_title && <div className="text-[10px] opacity-70 font-bold truncate">Re: {conv.listing_title}</div>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="bg-white p-6 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-100">
              {chatType === 'global' ? <Sparkles className="w-6 h-6" /> : <User className="w-6 h-6" />}
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight">
                {chatType === 'global' ? 'Global Campus Chat' : `Chat with ${directTarget?.name}`}
              </h2>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                {chatType === 'global' ? '1.2k members online' : 'Private Conversation'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-8 space-y-6 bg-gray-50/30">
          {messages?.map((msg, i) => (
            <div key={msg.id || i} className={cn("flex flex-col", msg.sender_id === profile?.id ? "items-end" : "items-start")}>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-tighter">{msg.sender_name || 'User'}</span>
                <span className="text-[8px] font-bold text-gray-300">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              <div className={cn(
                "max-w-[70%] px-6 py-3 rounded-[1.5rem] text-sm font-bold shadow-sm",
                msg.sender_id === profile?.id ? "bg-indigo-600 text-white rounded-tr-none" : "bg-white text-indigo-900 rounded-tl-none border border-gray-100"
              )}>
                {msg.content}
              </div>
            </div>
          ))}
        </div>

        <div className="p-6 bg-white border-t border-gray-100">
          <div className="flex gap-4">
            <input 
              className="flex-1 bg-gray-50 border-none rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-indigo-500"
              placeholder={chatType === 'global' ? "Message everyone..." : `Message ${directTarget?.name}...`}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
            />
            <Button onClick={handleSend} className="rounded-2xl px-8">
              <ArrowRight className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function LostFoundView({ profile, lostFound, refreshData, onEnquire }: { profile: UserProfile | null, lostFound: LostFound[], refreshData: () => void, onEnquire: (userId: number, userName: string, itemTitle: string) => void }) {
  const [isReporting, setIsReporting] = useState(false);
  const [newReport, setNewReport] = useState({ title: '', description: '', type: 'lost' as 'lost' | 'found', photo_url: '', tags: '', location_text: '' });
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsAnalyzing(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const base64 = (reader.result as string).split(',')[1];
        const analysis = await analyzeImage(base64);
        setNewReport(prev => ({ ...prev, ...analysis, photo_url: reader.result as string }));
      } catch (error) {
        console.error("Lost & Found image upload analysis failed:", error);
      } finally {
        setIsAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddReport = async () => {
    if (!profile) return;
    if (!newReport.title || !newReport.description) {
      alert("Please provide at least a title and description.");
      return;
    }
    
    setIsAnalyzing(true); // Reuse analyzing state for loading
    try {
      const payload = { 
        ...newReport, 
        user_id: profile.id,
        tags: Array.isArray(newReport.tags) ? newReport.tags.join(', ') : newReport.tags,
        title: newReport.title || 'Untitled Report'
      };

      if (newReport.type === 'lost') {
        await api.createLostItem(payload);
      } else {
        await api.createFoundItem(payload);
      }
      setIsReporting(false);
      setNewReport({ title: '', description: '', type: 'lost', photo_url: '', tags: '', location_text: '' });
      refreshData();
    } catch (error) {
      console.error("Failed to add report:", error);
      alert("Failed to submit report. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDelete = async (id: number, type: 'lost' | 'found') => {
    await api.deleteLostFound(type, id);
    refreshData();
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="space-y-8"
    >
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-3xl font-black tracking-tight">Lost & Found</h2>
          <p className="text-sm text-gray-500 font-medium">AI-powered matching for campus property.</p>
        </div>
        {profile?.role === 'student' && (
          <Button onClick={() => setIsReporting(true)}>
            <Plus className="w-4 h-4" />
            Report Item
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {lostFound?.map(report => (
          <Card key={report.id} className="p-0 overflow-hidden">
            <div className="relative">
              <img src={report.photo_url || 'https://picsum.photos/seed/lost/400/300'} className="w-full aspect-video object-cover" alt="" />
              <div className="absolute top-3 left-3 flex gap-2">
                <Badge variant={report.status === 'lost' ? 'rose' : 'emerald'}>{report.status}</Badge>
                {(profile?.id === report.user_id || profile?.role === 'admin') && (
                  <button onClick={() => handleDelete(report.id, report.status as any)} className="bg-white/90 p-1.5 rounded-lg text-rose-600 hover:bg-rose-600 hover:text-white transition-all">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm font-bold text-indigo-900 line-clamp-3">{report.description}</p>
              <div className="flex flex-wrap gap-2">
                {report.tags && report.tags.split(',').filter(t => t.trim()).map((tag, idx) => (
                  <span key={`${tag}-${idx}`} className="text-[10px] font-bold text-indigo-400 bg-indigo-50 px-2 py-1 rounded-md">#{tag.trim()}</span>
                ))}
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-gray-50">
                <span className="text-[10px] font-bold text-gray-400 uppercase">{report.location_text}</span>
                <div className="flex gap-2">
                  {profile?.id !== report.user_id && (
                    <Button variant="outline" size="sm" onClick={() => onEnquire(report.user_id, report.user_name || 'User', report.title || report.description)}>Enquire</Button>
                  )}
                  <Button variant="ghost" size="sm">I found this</Button>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Report Modal */}
      <AnimatePresence>
        {isReporting && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-indigo-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2.5rem] p-8 max-w-xl w-full shadow-2xl space-y-8"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-black tracking-tight">Report Item</h3>
                <button onClick={() => setIsReporting(false)}><X /></button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div className="aspect-square bg-gray-50 rounded-3xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center relative overflow-hidden">
                    {newReport.photo_url ? (
                      <img src={newReport.photo_url} className="w-full h-full object-cover" alt="" />
                    ) : (
                      <>
                        <Camera className="w-8 h-8 text-gray-300 mb-2" />
                        <span className="text-xs font-bold text-gray-400 uppercase">Upload Photo</span>
                      </>
                    )}
                    <input type="file" className="absolute inset-0 opacity-0 cursor-pointer" onChange={handleImageUpload} />
                    {isAnalyzing && (
                      <div className="absolute inset-0 bg-indigo-600/80 backdrop-blur-sm flex flex-col items-center justify-center text-white">
                        <Sparkles className="animate-pulse w-8 h-8 mb-2" />
                        <span className="text-xs font-bold uppercase tracking-widest">AI Analyzing...</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Type</label>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => setNewReport({ ...newReport, type: 'lost' })}
                        className={cn('flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all', newReport.type === 'lost' ? 'bg-rose-50 border-rose-200 text-rose-600' : 'border-gray-100 text-gray-400')}
                      >Lost</button>
                      <button 
                        onClick={() => setNewReport({ ...newReport, type: 'found' })}
                        className={cn('flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all', newReport.type === 'found' ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'border-gray-100 text-gray-400')}
                      >Found</button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Title</label>
                    <input 
                      className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500" 
                      value={newReport.title}
                      onChange={e => setNewReport({ ...newReport, title: e.target.value })}
                      placeholder="e.g. Lost Blue Umbrella"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Location</label>
                    <input 
                      className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500" 
                      value={newReport.location_text}
                      onChange={e => setNewReport({ ...newReport, location_text: e.target.value })}
                      placeholder="e.g. Main Library"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Description</label>
                <textarea 
                  className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500 h-24"
                  value={newReport.description}
                  onChange={e => setNewReport({ ...newReport, description: e.target.value })}
                  placeholder="Describe the item in detail..."
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Tags (comma separated)</label>
                <input 
                  className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500" 
                  value={newReport.tags}
                  onChange={e => setNewReport({ ...newReport, tags: e.target.value })}
                  placeholder="e.g. electronics, blue, expensive"
                />
              </div>

              <div className="flex gap-4">
                <Button variant="outline" className="flex-1" onClick={() => setIsReporting(false)}>Cancel</Button>
                <Button className="flex-1" onClick={handleAddReport}>Submit Report</Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function WorkspaceView({ profile, setProfile, bids }: { profile: UserProfile | null, setProfile: any, bids: Bid[] }) {
  const [isImporting, setIsImporting] = useState(false);
  const [csvData, setCsvData] = useState('');
  const [isCalculating, setIsCalculating] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    const extension = file.name.split('.').pop()?.toLowerCase();

    if (extension === 'csv') {
      reader.onload = (event) => {
        const text = event.target?.result as string;
        setCsvData(text);
      };
      reader.readAsText(file);
    } else if (extension === 'xlsx' || extension === 'xls') {
      reader.onload = (event) => {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const csv = XLSX.utils.sheet_to_csv(worksheet);
        setCsvData(csv);
      };
      reader.readAsArrayBuffer(file);
    } else {
      alert('Please upload a CSV or Excel file.');
    }
  };

  const handleImport = async () => {
    if (!profile) return;
    setIsCalculating(true);
    try {
      const result = await calculateMeritScore(csvData);
      const updatedProfile = { 
        ...profile, 
        meritScore: result.score, 
        academicScore: result.academicScore,
        skills: result.skills,
        academicData: JSON.stringify({ raw: csvData, analysis: result.analysis })
      };
      
      // Save to server
      await api.updateAcademicData(profile.id, { 
        academic_data: { raw: csvData, analysis: result.analysis },
        academic_score: result.academicScore
      });
      await api.updateProfile(profile.id, { 
        meritScore: result.score, 
        skills: result.skills 
      });
      
      setProfile(updatedProfile);
      setIsImporting(false);
      setCsvData('');
    } catch (error) {
      console.error("Failed to calculate merit score:", error);
    } finally {
      setIsCalculating(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="space-y-8"
    >
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-3xl font-black tracking-tight">Student Workspace</h2>
          <p className="text-sm text-gray-500 font-medium">Track your merit score and academic growth.</p>
        </div>
        <Button onClick={() => setIsImporting(true)}>
          <FileText className="w-4 h-4" />
          Import Academic Data
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Profile Card */}
        <Card className="lg:col-span-1 space-y-8">
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="relative">
              <img src={profile?.photoURL || 'https://picsum.photos/seed/user/200/200'} className="w-24 h-24 rounded-[2rem] border-4 border-indigo-50 shadow-xl" alt="" />
              <div className="absolute -bottom-2 -right-2 bg-indigo-600 text-white p-2 rounded-xl shadow-lg">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="space-y-2 w-full">
              <h3 className="text-2xl font-black text-indigo-900">{profile?.name}</h3>
              <div className="flex flex-col items-center gap-1">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">USN</label>
                <input 
                  className="bg-transparent border-b border-gray-100 focus:border-indigo-600 text-center text-xs font-bold text-gray-600 outline-none w-full"
                  value={profile?.usn || ''}
                  onChange={async (e) => {
                    const newUsn = e.target.value;
                    setProfile((prev: any) => prev ? ({ ...prev, usn: newUsn }) : null);
                    if (profile) {
                      await api.updateProfile(profile.id, { usn: newUsn });
                    }
                  }}
                  placeholder="Enter USN"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 bg-indigo-50 rounded-2xl">
              <div className="flex items-center gap-3">
                <Award className="text-indigo-600 w-5 h-5" />
                <span className="text-sm font-bold text-indigo-900">Merit Score</span>
              </div>
              <span className="text-2xl font-black text-indigo-600">{profile?.meritScore || 0}</span>
            </div>
            <div className="flex items-center justify-between p-4 bg-emerald-50 rounded-2xl">
              <div className="flex items-center gap-3">
                <Zap className="text-emerald-600 w-5 h-5" />
                <span className="text-sm font-bold text-emerald-900">Skills Tracked</span>
              </div>
              <span className="text-2xl font-black text-emerald-600">
                {Array.isArray(profile?.skills) ? profile.skills.length : 0}
              </span>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Skill Cloud</h4>
            <div className="flex flex-wrap gap-2">
              {Array.isArray(profile?.skills) ? profile.skills.map((skill, index) => (
                <span key={`${skill}-${index}`} className="px-3 py-1 bg-gray-50 border border-gray-100 rounded-lg text-xs font-bold text-gray-600">{skill}</span>
              )) : (typeof profile?.skills === 'string' ? (
                (() => {
                  try {
                    const parsed = JSON.parse(profile.skills);
                    return Array.isArray(parsed) ? parsed.map((skill, index) => (
                      <span key={`${skill}-${index}`} className="px-3 py-1 bg-gray-50 border border-gray-100 rounded-lg text-xs font-bold text-gray-600">{skill}</span>
                    )) : null;
                  } catch (e) {
                    return null;
                  }
                })()
              ) : null)}
            </div>
          </div>
        </Card>

        {/* Analysis & Progress */}
        <Card className="lg:col-span-2 space-y-8">
          <div className="space-y-4">
            <h3 className="text-xl font-black text-indigo-900">Academic Analysis</h3>
            <div className="p-6 bg-gray-50 rounded-2xl border border-gray-100 min-h-[200px] text-sm text-gray-600 leading-relaxed">
              {(() => {
                if (!profile?.academicData) return "Import your academic data (CSV/Excel) to see a detailed AI analysis of your performance and merit score breakdown.";
                try {
                  const data = typeof profile?.academicData === 'string' ? JSON.parse(profile.academicData) : profile?.academicData;
                  return data?.analysis || "No analysis available.";
                } catch (e) {
                  return "Error parsing academic data.";
                }
              })()}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Marketplace Benefits</h4>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-3 border border-gray-100 rounded-xl">
                  <span className="text-xs font-bold">Merit Discount ({profile?.tier === 'gold' ? '20%' : profile?.tier === 'silver' ? '10%' : profile?.tier === 'bronze' ? '5%' : '0%'})</span>
                  <span className="text-xs font-black text-emerald-600">
                    {profile?.tier === 'gold' ? '20% OFF' : profile?.tier === 'silver' ? '10% OFF' : profile?.tier === 'bronze' ? '5% OFF' : 'NO DISCOUNT'}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 border border-gray-100 rounded-xl">
                  <span className="text-xs font-bold">Priority Listings</span>
                  <CheckCircle className="w-4 h-4 text-emerald-500" />
                </div>
              </div>
            </div>
            <div className="space-y-4">
              <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Investment Readiness</h4>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-3 border border-gray-100 rounded-xl">
                  <span className="text-xs font-bold">Bidding Status</span>
                  <Badge variant={(bids?.length || 0) > 0 ? "emerald" : "amber"}>
                    {bids?.some(b => b.status === 'accepted') ? 'Funded' : (bids?.length || 0) > 0 ? 'Active Bids' : 'Awaiting Bids'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between p-3 border border-gray-100 rounded-xl">
                  <span className="text-xs font-bold">Market Cap</span>
                  <span className="text-xs font-black text-indigo-600">₹{Math.round((profile?.meritScore || 50) * 5000 / 100000)}L</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bid Status Section */}
          {profile?.role === 'student' && (bids?.length || 0) > 0 && (
            <div className="mt-8 pt-8 border-t border-gray-100 space-y-4">
              <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Recent Bids Status</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {bids?.slice(0, 4).map(bid => (
                  <div key={bid.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100">
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-indigo-900">{bid.bidder_name || 'Investor'}</span>
                      <span className="text-[10px] text-gray-400">₹{bid.amount}</span>
                    </div>
                    <Badge variant={bid.status === 'accepted' ? 'emerald' : bid.status === 'rejected' ? 'rose' : 'amber'}>
                      {bid.status.toUpperCase()}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Import Modal */}
      <AnimatePresence>
        {isImporting && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-indigo-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2.5rem] p-8 max-w-xl w-full shadow-2xl space-y-8"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-black tracking-tight">Import Academic Data</h3>
                <button onClick={() => setIsImporting(false)}><X /></button>
              </div>

              <div className="space-y-4">
                <p className="text-sm text-gray-500">Upload your academic records (CSV or Excel) or paste them below. Gemini AI will analyze your performance to update your Merit Score.</p>
                
                <div className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-2xl p-8 bg-gray-50 hover:bg-gray-100 transition-colors relative group">
                  <Upload className="w-8 h-8 text-gray-400 mb-2 group-hover:text-indigo-500 transition-colors" />
                  <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">Click to upload CSV or Excel</span>
                  <input 
                    type="file" 
                    accept=".csv, .xlsx, .xls" 
                    className="absolute inset-0 opacity-0 cursor-pointer" 
                    onChange={handleFileUpload}
                  />
                </div>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                    <div className="w-full border-t border-gray-200"></div>
                  </div>
                  <div className="relative flex justify-center text-xs uppercase font-bold">
                    <span className="bg-white px-2 text-gray-400">Or paste raw data</span>
                  </div>
                </div>

                <textarea 
                  className="w-full bg-gray-50 border-none rounded-2xl px-6 py-4 text-sm font-mono focus:ring-2 focus:ring-indigo-500 h-48"
                  placeholder="Semester,Subject,Grade,GPA\n1,Mathematics,A,4.0\n1,Physics,B,3.5..."
                  value={csvData}
                  onChange={e => setCsvData(e.target.value)}
                />
              </div>

              <div className="flex gap-4">
                <Button variant="outline" className="flex-1" onClick={() => setIsImporting(false)}>Cancel</Button>
                <Button className="flex-1" onClick={handleImport} disabled={isCalculating}>
                  {isCalculating ? <Sparkles className="animate-spin w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                  {isCalculating ? 'Analyzing...' : 'Calculate Score'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function InvestmentView({ profile, bids, refreshData }: { profile: UserProfile | null, bids: Bid[], refreshData: () => void }) {
  const [isBidding, setIsBidding] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<UserProfile | null>(null);
  const [bidAmount, setBidAmount] = useState(10000);
  const [incomePercentage, setIncomePercentage] = useState(5);
  const [duration, setDuration] = useState(36);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [bonds, setBonds] = useState<Bond[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      if (!profile) return;
      setIsLoading(true);
      try {
        if (profile.role === 'bidder') {
          const studentsData = await api.getStudents();
          setStudents(Array.isArray(studentsData) ? studentsData : []);
          const bondsData = await api.getBonds({ bidder_id: profile.id });
          setBonds(Array.isArray(bondsData) ? bondsData : []);
        } else if (profile.role === 'student') {
          const bondsData = await api.getBonds({ student_id: profile.id });
          setBonds(Array.isArray(bondsData) ? bondsData : []);
        }
      } catch (error) {
        console.error("Failed to fetch investment data:", error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [profile]);

  const handlePlaceBid = async () => {
    if (!profile || !selectedStudent) return;
    try {
      await api.createBid({
        student_id: selectedStudent.id,
        bidder_id: profile.id,
        amount: bidAmount,
        income_percentage: incomePercentage,
        duration_months: duration
      });
      setIsBidding(false);
      setSelectedStudent(null);
      refreshData();
    } catch (error) {
      console.error("Failed to place bid:", error);
      alert("Failed to place bid. Please try again.");
    }
  };

  const handleAcceptBid = async (bidId: number) => {
    try {
      await api.acceptBid(bidId);
      refreshData();
      // Refetch bonds
      if (profile) {
        const bondsData = await api.getBonds({ student_id: profile.id });
        setBonds(bondsData);
      }
    } catch (error) {
      console.error("Failed to accept bid:", error);
    }
  };

  const handleRejectBid = async (bidId: number) => {
    try {
      await api.rejectBid(bidId);
      refreshData();
    } catch (error) {
      console.error("Failed to reject bid:", error);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="space-y-8"
    >
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-3xl font-black tracking-tight">P2P Investment Dashboard</h2>
          <p className="text-sm text-gray-500 font-medium">The Student Stock Market: Trade potential, build futures.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Market Profile Card */}
        <Card className="lg:col-span-1 bg-indigo-900 text-white border-none p-8 space-y-8">
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-indigo-300 uppercase tracking-widest">
              {profile?.role === 'student' ? 'Your Market Cap' : 'Portfolio Value'}
            </h3>
            <div className="text-5xl font-black">
              ₹{profile?.role === 'student' 
                ? Math.round((profile?.meritScore || 50) * 5000)
                : (bonds?.reduce((acc, b) => acc + b.amount, 0) || 0)}
            </div>
            <div className="flex items-center gap-2 text-emerald-400 text-sm font-bold">
              <TrendingUp className="w-4 h-4" />
              +12.5% this month
            </div>
          </div>

          {profile?.role === 'student' && (
            <div className="space-y-4">
              <div className="flex justify-between text-xs font-bold text-indigo-200 uppercase">
                <span>Merit Score</span>
                <span>{profile.meritScore || 'N/A'}</span>
              </div>
              <div className="w-full bg-indigo-800 rounded-full h-2">
                <div 
                  className="bg-emerald-400 h-full rounded-full transition-all duration-1000" 
                  style={{ width: `${profile.meritScore || 0}%` }} 
                />
              </div>
              <div className="flex justify-between text-xs font-bold text-indigo-200 uppercase">
                <span>Academic Score</span>
                <span>{profile.academicScore || 'N/A'}</span>
              </div>
              <div className="w-full bg-indigo-800 rounded-full h-2">
                <div 
                  className="bg-indigo-400 h-full rounded-full transition-all duration-1000" 
                  style={{ width: `${profile.academicScore || 0}%` }} 
                />
              </div>
            </div>
          )}

          <div className="pt-8 border-t border-indigo-800 space-y-4">
            <h4 className="text-xs font-bold text-indigo-300 uppercase tracking-widest">Active Success Bonds</h4>
            {(bonds?.length || 0) === 0 ? (
              <p className="text-xs text-indigo-400 italic">No active bonds yet.</p>
            ) : (
              <div className="space-y-3">
                {bonds?.map(bond => (
                  <div key={bond.id} className="p-3 bg-indigo-800/50 rounded-xl border border-indigo-700/50">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[10px] font-black uppercase tracking-widest text-indigo-300">
                        {profile?.role === 'student' ? 'Investor' : 'Student'}
                      </span>
                      <Badge variant="emerald" className="text-[8px] px-1 py-0">ACTIVE</Badge>
                    </div>
                    <div className="text-sm font-bold">{profile?.role === 'student' ? bond.bidder_name : bond.student_name}</div>
                    <div className="flex justify-between text-[10px] font-bold text-indigo-300 mt-2">
                      <span>{bond.income_percentage}% Income</span>
                      <span>{bond.duration_months} Months</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Main Content Area */}
        <Card className="lg:col-span-2 space-y-6">
          {profile?.role === 'bidder' ? (
            <>
              <h3 className="text-xl font-black text-indigo-900">Available Students for Investment</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {students?.map(student => (
                  <div key={student.id} className="p-6 bg-gray-50 rounded-3xl border border-gray-100 space-y-4">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                        <User className="text-indigo-600" />
                      </div>
                      <div>
                        <div className="text-sm font-black text-indigo-900">{student.name}</div>
                        <div className="flex gap-2 mt-1">
                          <Badge variant="indigo" className="text-[8px]">Merit: {student.meritScore || 0}</Badge>
                          <Badge variant="amber" className="text-[8px]">Acad: {student.academicScore || 0}</Badge>
                        </div>
                      </div>
                    </div>
                    <Button 
                      className="w-full" 
                      size="sm"
                      onClick={() => {
                        setSelectedStudent(student);
                        setIsBidding(true);
                      }}
                    >
                      Place Investment Bid
                    </Button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h3 className="text-xl font-black text-indigo-900">Your Investment Bids</h3>
              <div className="space-y-4">
                {(bids?.length || 0) === 0 ? (
                  <div className="text-center py-12 space-y-4">
                    <TrendingUp className="w-12 h-12 text-gray-100 mx-auto" />
                    <p className="text-gray-400 font-bold">No active bids yet. Upload academic data to attract investors!</p>
                  </div>
                ) : (
                  bids?.map(bid => (
                    <div key={bid.id} className="flex items-center justify-between p-6 bg-gray-50 rounded-3xl border border-gray-100">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                          <User className="text-indigo-600" />
                        </div>
                        <div>
                          <div className="text-sm font-black text-indigo-900">{bid.bidder_name || 'Hiring Manager'}</div>
                          <div className="flex gap-2 mt-1">
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{bid.income_percentage}% Income Share</span>
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">•</span>
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{bid.duration_months} Months</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-right space-y-3">
                        <div className="text-xl font-black text-indigo-600">₹{bid.amount}</div>
                        {bid.status === 'pending' ? (
                          <div className="flex gap-2">
                            <Button size="sm" variant="outline" className="h-8 text-[10px]" onClick={() => handleRejectBid(bid.id)}>Reject</Button>
                            <Button size="sm" className="h-8 text-[10px]" onClick={() => handleAcceptBid(bid.id)}>Accept Bid</Button>
                          </div>
                        ) : (
                          <Badge variant={bid.status === 'accepted' ? 'emerald' : 'rose'}>
                            {bid.status.toUpperCase()}
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Bidding Modal */}
      <AnimatePresence>
        {isBidding && selectedStudent && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-indigo-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2.5rem] p-8 max-w-xl w-full shadow-2xl space-y-8"
            >
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h3 className="text-2xl font-black tracking-tight">Invest in {selectedStudent.name}</h3>
                  <p className="text-xs text-gray-500 font-bold uppercase tracking-widest">Merit Score: {selectedStudent.meritScore || 0}</p>
                </div>
                <button onClick={() => { setIsBidding(false); setSelectedStudent(null); }}><X /></button>
              </div>

              <div className="space-y-6">
                <div className="space-y-4">
                  <div className="flex justify-between text-xs font-black uppercase tracking-widest text-gray-400">
                    <span>Investment Amount</span>
                    <span className="text-indigo-600">₹{bidAmount}</span>
                  </div>
                  <input 
                    type="range" min="5000" max="200000" step="5000"
                    className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    value={bidAmount}
                    onChange={e => setBidAmount(Number(e.target.value))}
                  />
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between text-xs font-black uppercase tracking-widest text-gray-400">
                    <span>Income Share (%)</span>
                    <span className="text-indigo-600">{incomePercentage}%</span>
                  </div>
                  <input 
                    type="range" min="1" max="20" step="0.5"
                    className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    value={incomePercentage}
                    onChange={e => setIncomePercentage(Number(e.target.value))}
                  />
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between text-xs font-black uppercase tracking-widest text-gray-400">
                    <span>Duration (Months)</span>
                    <span className="text-indigo-600">{duration} Months</span>
                  </div>
                  <input 
                    type="range" min="6" max="60" step="6"
                    className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    value={duration}
                    onChange={e => setDuration(Number(e.target.value))}
                  />
                </div>

                <Card className="bg-indigo-50 border-indigo-100 p-4 flex gap-4 items-start" hover={false}>
                  <ShieldCheck className="text-indigo-600 w-5 h-5 shrink-0" />
                  <p className="text-[10px] text-indigo-800 leading-relaxed">
                    This investment creates a <strong>Success Bond</strong>. You will receive {incomePercentage}% of the student's future income for {duration} months after they secure employment.
                  </p>
                </Card>
              </div>

              <div className="flex gap-4">
                <Button variant="outline" className="flex-1" onClick={() => { setIsBidding(false); setSelectedStudent(null); }}>Cancel</Button>
                <Button className="flex-1" onClick={handlePlaceBid}>Send Investment Bid</Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function CampusCalendar({ meetups, onDateSelect }: { meetups: any[], onDateSelect: (date: Date) => void }) {
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const renderHeader = () => {
    return (
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-xl font-black text-indigo-900">{format(currentMonth, 'MMMM yyyy')}</h3>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>
    );
  };

  const renderDays = () => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return (
      <div className="grid grid-cols-7 mb-2">
        {days.map(day => (
          <div key={day} className="text-center text-[10px] font-black text-gray-400 uppercase tracking-widest py-2">
            {day}
          </div>
        ))}
      </div>
    );
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);

    const calendarDays = eachDayOfInterval({
      start: startDate,
      end: endDate,
    });

    return (
      <div className="grid grid-cols-7 gap-px bg-gray-100 border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
        {calendarDays.map((day, idx) => {
          const dayMeetups = meetups.filter(m => m.scheduled_at && isSameDay(new Date(m.scheduled_at), day));
          const isSelected = isSameDay(day, new Date());
          const isCurrentMonth = isSameMonth(day, monthStart);

          return (
            <div 
              key={day.toString()}
              onClick={() => onDateSelect(day)}
              className={cn(
                "min-h-[100px] bg-white p-2 transition-all cursor-pointer hover:bg-indigo-50/50",
                !isCurrentMonth && "bg-gray-50/50 text-gray-300",
                isSameDay(day, new Date()) && "bg-indigo-50/30"
              )}
            >
              <div className="flex justify-between items-start mb-1">
                <span className={cn(
                  "text-xs font-bold w-6 h-6 flex items-center justify-center rounded-lg",
                  isSameDay(day, new Date()) ? "bg-indigo-600 text-white" : "text-gray-700"
                )}>
                  {format(day, 'd')}
                </span>
              </div>
              <div className="space-y-1">
                {dayMeetups.map((m, i) => (
                  <div key={i} className="text-[9px] font-bold bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded truncate">
                    {m.location_name?.split(' ')[0] || 'Meetup'}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <Card className="p-8" hover={false}>
      {renderHeader()}
      {renderDays()}
      {renderCells()}
    </Card>
  );
}

function MeetupView({ profile, refreshData }: { profile: UserProfile | null, refreshData: () => void }) {
  const [meetups, setMeetups] = useState<any[]>([]);
  const [isScheduling, setIsScheduling] = useState(false);
  const [newMeetup, setNewMeetup] = useState({ location: 'Main Library Hub', time: '', purpose: 'Marketplace Handover' });

  useEffect(() => {
    if (!profile) return;
    const fetchMeetups = async () => {
      const data = await api.getMeetups(profile.id);
      setMeetups(data);
    };
    fetchMeetups();
    const interval = setInterval(fetchMeetups, 5000);
    return () => clearInterval(interval);
  }, [profile]);

  const handleSchedule = async () => {
    if (!profile) return;
    await api.createMeetup({
      user_id: profile.id,
      location_name: newMeetup.location,
      purpose: newMeetup.purpose,
      scheduled_at: newMeetup.time
    });
    setIsScheduling(false);
    refreshData();
  };

  const handleExport = () => {
    if (meetups.length === 0) return;
    const exportItems = meetups.map(m => ({
      Purpose: m.purpose,
      Location: m.location_name,
      Time: m.scheduled_at ? format(new Date(m.scheduled_at), 'yyyy-MM-dd HH:mm') : 'N/A',
      Status: m.status
    }));
    exportData.toExcel(exportItems, `Campus_Meetups_${format(new Date(), 'yyyyMMdd')}`);
  };

  const handleDateSelect = (date: Date) => {
    const localDateTime = format(date, "yyyy-MM-dd'T'HH:mm");
    setNewMeetup({ ...newMeetup, time: localDateTime });
    setIsScheduling(true);
  };

  const handleUpdateStatus = async (id: number, status: string) => {
    await api.updateMeetupStatus(id, status);
    const data = await api.getMeetups(profile?.id);
    setMeetups(data);
    refreshData();
  };

  const handleDeleteMeetup = async (id: number) => {
    if (!confirm('Are you sure you want to cancel this meetup?')) return;
    await api.deleteMeetup(id);
    const data = await api.getMeetups(profile?.id);
    setMeetups(data);
    refreshData();
  };

  const hotspots = [
    'Main Library Hub',
    'Student Center Plaza',
    'Engineering Block Cafe',
    'Campus Sports Ground',
    'Verified Hotspot - Gate 2'
  ];

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="space-y-8"
    >
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-3xl font-black tracking-tight text-indigo-900">Meetup Scheduler</h2>
          <p className="text-sm text-gray-500 font-medium">Secure physical handovers at verified campus hotspots.</p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={handleExport} disabled={meetups.length === 0}>
            <Download className="w-4 h-4" />
            Export
          </Button>
          <Button onClick={() => setIsScheduling(true)}>
            <Calendar className="w-4 h-4" />
            Schedule Meetup
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <CampusCalendar meetups={meetups} onDateSelect={handleDateSelect} />
        </div>
        <div className="space-y-6">
          <h3 className="text-xl font-black text-indigo-900">Upcoming Meetups</h3>
          <div className="space-y-4">
            {meetups.length === 0 ? (
              <div className="text-center py-12 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                <MapPin className="w-8 h-8 text-gray-200 mx-auto mb-2" />
                <p className="text-xs text-gray-400 font-bold">No meetups scheduled</p>
              </div>
            ) : (
              meetups.map(m => (
                <Card key={m.id} className={cn("p-4 space-y-3", m.status === 'completed' && "opacity-60 grayscale")} hover={false}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant={m.status === 'completed' ? 'emerald' : 'indigo'} className="text-[9px]">{m.purpose}</Badge>
                      {m.status === 'completed' && <CheckCircle className="w-3 h-3 text-emerald-600" />}
                    </div>
                    <span className="text-[9px] font-black text-gray-400 uppercase">{m.status}</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                      <MapPin className="w-3 h-3 text-indigo-600" />
                      {m.location_name}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-gray-500 font-medium">
                      <Calendar className="w-3 h-3" />
                      {m.scheduled_at ? format(new Date(m.scheduled_at), 'MMM d, h:mm a') : 'TBD'}
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    {m.status !== 'completed' && (
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="flex-1 h-8 text-[9px] font-black text-emerald-600 hover:bg-emerald-50"
                        onClick={() => handleUpdateStatus(m.id, 'completed')}
                      >
                        Complete
                      </Button>
                    )}
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="flex-1 h-8 text-[9px] font-black text-rose-600 hover:bg-rose-50"
                      onClick={() => handleDeleteMeetup(m.id)}
                    >
                      Cancel
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isScheduling && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-indigo-900/40 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2.5rem] p-8 max-w-md w-full shadow-2xl space-y-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black tracking-tight">Schedule Handover</h3>
                <button onClick={() => setIsScheduling(false)}><X /></button>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Hotspot Location</label>
                  <select 
                    className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500"
                    value={newMeetup.location}
                    onChange={e => setNewMeetup({ ...newMeetup, location: e.target.value })}
                  >
                    {hotspots.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Date & Time</label>
                  <input 
                    type="datetime-local"
                    className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500"
                    value={newMeetup.time}
                    onChange={e => setNewMeetup({ ...newMeetup, time: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Purpose</label>
                  <input 
                    className="w-full bg-gray-50 border-none rounded-xl px-4 py-2 text-sm font-bold focus:ring-2 focus:ring-indigo-500"
                    value={newMeetup.purpose}
                    onChange={e => setNewMeetup({ ...newMeetup, purpose: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex gap-4">
                <Button variant="outline" className="flex-1" onClick={() => setIsScheduling(false)}>Cancel</Button>
                <Button className="flex-1" onClick={handleSchedule}>Confirm Meetup</Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function SupportView() {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: 'Hello! I am your EcoCampus Support Bot. How can I help you today?' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const userMsg: Message = { role: 'user', text: input };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);
    try {
      const response = await chatWithGemini([...messages, userMsg]);
      setMessages(prev => [...prev, { role: 'model', text: response }]);
    } catch (error) {
      setMessages(prev => [...prev, { role: 'model', text: 'Sorry, I encountered an error. Please try again.' }]);
    }
    setIsLoading(false);
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="max-w-3xl mx-auto h-[70vh] flex flex-col"
    >
      <Card className="flex-1 flex flex-col p-0 overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center">
            <MessageSquare className="text-white w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-black text-indigo-900">EcoCampus Support</h3>
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">AI Agent Online</span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages?.map((msg, idx) => (
            <div key={idx} className={cn('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div className={cn(
                'max-w-[80%] p-4 rounded-2xl text-sm font-medium leading-relaxed',
                msg.role === 'user' ? 'bg-indigo-600 text-white rounded-tr-none' : 'bg-gray-100 text-gray-800 rounded-tl-none'
              )}>
                {msg.text}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 p-4 rounded-2xl rounded-tl-none flex gap-2">
                <div className="w-2 h-2 bg-gray-300 rounded-full animate-bounce" />
                <div className="w-2 h-2 bg-gray-300 rounded-full animate-bounce [animation-delay:0.2s]" />
                <div className="w-2 h-2 bg-gray-300 rounded-full animate-bounce [animation-delay:0.4s]" />
              </div>
            </div>
          )}
        </div>

        <div className="p-6 border-t border-gray-100 bg-gray-50">
          <div className="flex gap-2">
            <input 
              className="flex-1 bg-white border-none rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-indigo-500 shadow-sm"
              placeholder="Ask me anything about EcoCampus..."
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
            />
            <Button onClick={handleSend} disabled={isLoading}>
              <ArrowRight className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
