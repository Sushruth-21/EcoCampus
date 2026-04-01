import { useState, useEffect } from 'react';
import { Card, Button, Badge } from '../App';
import { api } from '../lib/api';
import { exportData } from '../lib/export';
import { UserProfile, Item, Bid } from '../types';
import { FileText, Download, Users, ShoppingBag, TrendingUp } from 'lucide-react';

export default function AdminDashboard() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [listings, setListings] = useState<Item[]>([]);
  const [bids, setBids] = useState<Bid[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [u, l, b] = await Promise.all([
        api.getAdminUsers(),
        api.getAdminListings(),
        api.getAdminBids()
      ]);
      setUsers(u);
      setListings(l);
      setBids(b);
    } catch (error) {
      console.error("Failed to load admin data", error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUser = async (id: number) => {
    try {
      await api.deleteUser(id);
      loadData();
    } catch (error) {
      console.error("Failed to delete user", error);
    }
  };

  const handleExport = (type: 'json' | 'excel' | 'pdf', dataType: 'users' | 'listings' | 'bids' | 'all' = 'all') => {
    const data = { users, listings, bids };
    const fileName = `campus_nexus_${dataType}_${new Date().toISOString().split('T')[0]}`;
    
    if (type === 'json') {
      exportData.toJSON(dataType === 'all' ? data : data[dataType], fileName);
    } else if (type === 'excel') {
      const exportDataObj = dataType === 'all' ? data : data[dataType];
      exportData.toExcel(exportDataObj as any, fileName);
    } else if (type === 'pdf') {
      const exportArr = dataType === 'all' ? users : data[dataType];
      const title = dataType === 'all' ? "Student Profiles Report" : `${dataType.charAt(0).toUpperCase() + dataType.slice(1)} Report`;
      exportData.toPDF(exportArr as any[], fileName, title);
    }
  };

  if (loading) return <div className="p-8 text-center font-bold">Loading Admin Dashboard...</div>;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-black tracking-tight">Admin Control Center</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => handleExport('json')}>
            <Download className="w-4 h-4" /> JSON
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('excel')}>
            <Download className="w-4 h-4" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('pdf')}>
            <Download className="w-4 h-4" /> PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="bg-indigo-50 border-indigo-100">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                <Users />
              </div>
              <div>
                <div className="text-xs font-bold text-indigo-400 uppercase">Total Users</div>
                <div className="text-2xl font-black">{users.length}</div>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Button variant="ghost" size="sm" onClick={() => handleExport('excel', 'users')}>
                <Download className="w-3 h-3" />
              </Button>
            </div>
          </div>
        </Card>
        <Card className="bg-emerald-50 border-emerald-100">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-emerald-600 rounded-xl flex items-center justify-center text-white">
                <ShoppingBag />
              </div>
              <div>
                <div className="text-xs font-bold text-emerald-400 uppercase">Total Listings</div>
                <div className="text-2xl font-black">{listings.length}</div>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Button variant="ghost" size="sm" onClick={() => handleExport('excel', 'listings')}>
                <Download className="w-3 h-3" />
              </Button>
            </div>
          </div>
        </Card>
        <Card className="bg-amber-50 border-amber-100">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-amber-600 rounded-xl flex items-center justify-center text-white">
                <TrendingUp />
              </div>
              <div>
                <div className="text-xs font-bold text-amber-400 uppercase">Total Bids</div>
                <div className="text-2xl font-black">{bids.length}</div>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Button variant="ghost" size="sm" onClick={() => handleExport('excel', 'bids')}>
                <Download className="w-3 h-3" />
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <div className="space-y-6">
        <h3 className="text-xl font-black">Student Profiles</h3>
        <div className="overflow-x-auto rounded-2xl border border-gray-100">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-400 uppercase text-[10px] font-black">
              <tr>
                <th className="px-6 py-4">Name</th>
                <th className="px-6 py-4">Email</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {users.map(u => (
                <tr key={`user-${u.id}`} className="hover:bg-gray-50/50">
                  <td className="px-6 py-4 font-bold">{u.name}</td>
                  <td className="px-6 py-4 text-gray-500">{u.email}</td>
                  <td className="px-6 py-4">
                    <Badge variant={u.role === 'admin' ? 'rose' : u.role === 'bidder' ? 'amber' : 'indigo'}>
                      {u.role}
                    </Badge>
                  </td>
                  <td className="px-6 py-4">
                    {u.verified ? <Badge variant="emerald">Verified</Badge> : <Badge variant="amber">Pending</Badge>}
                  </td>
                  <td className="px-6 py-4">
                    {u.role !== 'admin' && (
                      <Button variant="ghost" size="sm" className="text-rose-600 hover:bg-rose-50" onClick={() => handleDeleteUser(u.id)}>
                        Delete
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          <h3 className="text-xl font-black">Recent Products</h3>
          <div className="space-y-2">
            {listings.slice(0, 5).map(l => (
              <div key={`listing-${l.id}`} className="flex items-center justify-between p-4 bg-white border border-gray-100 rounded-xl">
                <div>
                  <div className="font-bold">{l.title}</div>
                  <div className="text-xs text-gray-400">By {l.owner_name}</div>
                </div>
                <div className="font-black text-indigo-600">₹{l.price}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <h3 className="text-xl font-black">Recent Biddings</h3>
          <div className="space-y-2">
            {bids.slice(0, 5).map(b => (
              <div key={`bid-${b.id}`} className="flex items-center justify-between p-4 bg-white border border-gray-100 rounded-xl">
                <div>
                  <div className="font-bold">{b.bidder_name} bid on {b.student_name}</div>
                  <div className="text-xs text-gray-400">{b.income_percentage}% Income Share</div>
                </div>
                <div className="font-black text-emerald-600">₹{b.amount}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
