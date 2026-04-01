// Centralized API calls for the Campus Nexus application

const fetchWithTimeout = async (url: string, options: any = {}, timeout = 10000) => {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    throw error;
  }
};

export const api = {
  // Auth
  login: async (username: string, password?: string, role: 'admin' | 'bidder' | 'student' = 'bidder', email?: string) => {
    const res = await fetchWithTimeout('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, role, email })
    });
    return res.json();
  },
  
  register: async (name: string, email: string, password?: string) => {
    const res = await fetchWithTimeout('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password })
    });
    return res.json();
  },
  
  syncStudent: async (name: string, email: string, photo_url?: string) => {
    const res = await fetchWithTimeout('/api/auth/sync-student', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, photo_url })
    });
    return res.json();
  },

  // Admin
  getAdminUsers: async () => {
    const res = await fetchWithTimeout('/api/admin/users');
    return res.json();
  },
  
  getAdminListings: async () => {
    const res = await fetchWithTimeout('/api/admin/listings');
    return res.json();
  },
  
  getAdminBids: async () => {
    const res = await fetchWithTimeout('/api/admin/bids');
    return res.json();
  },

  // Listings
  getListings: async () => {
    const res = await fetchWithTimeout('/api/listings');
    return res.json();
  },
  
  createListing: async (listing: any) => {
    const res = await fetchWithTimeout('/api/listings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(listing)
    });
    return res.json();
  },
  
  deleteListing: async (id: number) => {
    const res = await fetchWithTimeout(`/api/listings/${id}`, { method: 'DELETE' });
    return res.json();
  },

  // Lost & Found
  getLostItems: async () => {
    const res = await fetchWithTimeout('/api/lost-items');
    return res.json();
  },
  
  getFoundItems: async () => {
    const res = await fetchWithTimeout('/api/found-items');
    return res.json();
  },
  
  createLostItem: async (item: any) => {
    const res = await fetchWithTimeout('/api/lost-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
    return res.json();
  },
  
  createFoundItem: async (item: any) => {
    const res = await fetchWithTimeout('/api/found-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
    return res.json();
  },
  
  deleteLostFound: async (type: 'lost' | 'found', id: number) => {
    const res = await fetchWithTimeout(`/api/lost-found/${type}/${id}`, { method: 'DELETE' });
    return res.json();
  },

  deleteUser: async (id: number) => {
    const res = await fetchWithTimeout(`/api/users/${id}`, { method: 'DELETE' });
    return res.json();
  },

  getStudents: async () => {
    const res = await fetchWithTimeout('/api/users?role=student');
    return res.json();
  },

  getBonds: async (params?: { student_id?: number, bidder_id?: number }) => {
    const query = params ? new URLSearchParams(params as any).toString() : '';
    const res = await fetchWithTimeout(`/api/bonds${query ? `?${query}` : ''}`);
    return res.json();
  },

  // Bids
  createBid: async (bid: any) => {
    const res = await fetchWithTimeout('/api/bids', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bid)
    });
    return res.json();
  },

  getBids: async (params?: { student_id?: number, bidder_id?: number }) => {
    const query = params ? new URLSearchParams(params as any).toString() : '';
    const res = await fetchWithTimeout(`/api/bids${query ? `?${query}` : ''}`);
    return res.json();
  },

  acceptBid: async (id: number) => {
    const res = await fetchWithTimeout(`/api/bids/${id}/accept`, { method: 'POST' });
    return res.json();
  },

  rejectBid: async (id: number) => {
    const res = await fetchWithTimeout(`/api/bids/${id}/reject`, { method: 'POST' });
    return res.json();
  },

  // Academic Data
  updateAcademicData: async (id: number, data: { academic_data: any, academic_score: number }) => {
    const res = await fetchWithTimeout(`/api/users/${id}/academic-data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  updateProfile: async (id: number, data: any) => {
    const res = await fetchWithTimeout(`/api/users/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  getMeetups: async (userId?: number) => {
    const res = await fetchWithTimeout(`/api/meetups${userId ? `?user_id=${userId}` : ''}`);
    return res.json();
  },

  createMeetup: async (meetup: any) => {
    const res = await fetchWithTimeout('/api/meetups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(meetup)
    });
    return res.json();
  },

  updateMeetupStatus: async (id: number, status: string) => {
    const res = await fetchWithTimeout(`/api/meetups/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    return res.json();
  },

  deleteMeetup: async (id: number) => {
    const res = await fetchWithTimeout(`/api/meetups/${id}`, { method: 'DELETE' });
    return res.json();
  },
  
  getGlobalMessages: async () => {
    const res = await fetchWithTimeout('/api/messages/global');
    return res.json();
  },
  
  getRoomMessages: async (roomId: string) => {
    const res = await fetchWithTimeout(`/api/messages/${roomId}`);
    return res.json();
  },

  getConversations: async (userId: number) => {
    const res = await fetchWithTimeout(`/api/conversations?user_id=${userId}`);
    return res.json();
  },

  getOrCreateConversation: async (user_a: number, user_b: number, listing_id?: number) => {
    const res = await fetchWithTimeout('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_a, user_b, listing_id })
    });
    return res.json();
  }
};
