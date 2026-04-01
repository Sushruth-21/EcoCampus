export interface UserProfile {
  id: number;
  uid?: string; // Firebase UID for students
  name: string;
  email: string;
  dept?: string;
  year?: number;
  verified: boolean;
  role: 'student' | 'admin' | 'bidder';
  meritScore?: number;
  tier?: 'gold' | 'silver' | 'bronze' | 'none';
  academicScore?: number;
  academicData?: string; // JSON string
  skills?: string[];
  photoURL?: string;
  usn?: string;
}

export interface Item {
  id: number;
  user_id: number;
  title: string;
  category: string;
  condition: string;
  price: number;
  is_donation: boolean;
  photo_url: string;
  status: 'active' | 'sold';
  owner_name?: string;
  description?: string; // Added for UI
}

export interface LostFound {
  id: number;
  user_id: number;
  title?: string;
  description: string;
  tags: string; // Comma-separated
  photo_url: string;
  location_text: string;
  status: 'lost' | 'found' | 'resolved';
  type?: 'lost' | 'found'; // Helper for UI
  user_name?: string;
}

export interface Bid {
  id: number;
  student_id: number;
  bidder_id: number;
  amount: number;
  income_percentage: number;
  duration_months: number;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
  student_name?: string;
  bidder_name?: string;
}

export interface Bond {
  id: number;
  bid_id: number;
  student_id: number;
  bidder_id: number;
  amount: number;
  income_percentage: number;
  duration_months: number;
  status: 'active' | 'completed';
  created_at: string;
  student_name?: string;
  bidder_name?: string;
}

export interface Message {
  role: 'user' | 'model';
  text: string;
}

export interface ChatMessage {
  id: number;
  sender_id: number;
  receiver_id?: number | null;
  room_id?: string | null;
  content: string;
  timestamp: string;
  sender_name?: string;
}
