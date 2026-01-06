// AI Asistan API Endpoint
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import jwt from 'jsonwebtoken';
import { createAIAssistant } from '@/lib/ai';

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

interface JWTPayload {
  userId: string;
  role: 'ADMIN' | 'USER';
  exp: number;
}

// Kullanıcı doğrulama
async function getCurrentUser(): Promise<{ userId: string; role: 'ADMIN' | 'USER' } | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth-token')?.value;

    if (!token) {
      return null;
    }

    const decoded = jwt.verify(token, JWT_SECRET) as JWTPayload;
    return {
      userId: decoded.userId,
      role: decoded.role
    };
  } catch {
    return null;
  }
}

// Chat endpoint
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json(
        { error: 'Oturum açmanız gerekiyor' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { message, conversationId } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { error: 'Mesaj gerekli' },
        { status: 400 }
      );
    }

    // AI Asistanı oluştur
    const assistant = await createAIAssistant(user.userId, user.role);
    
    // Sorguyu işle
    const response = await assistant.query(message);

    return NextResponse.json({
      success: true,
      response,
      conversationId: conversationId || generateConversationId(),
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('AI Chat Error:', error);
    return NextResponse.json(
      { error: 'AI asistan yanıt veremedi' },
      { status: 500 }
    );
  }
}

// GET - Hızlı öneriler
export async function GET() {
  try {
    const user = await getCurrentUser();
    
    if (!user) {
      return NextResponse.json(
        { error: 'Oturum açmanız gerekiyor' },
        { status: 401 }
      );
    }

    const assistant = await createAIAssistant(user.userId, user.role);
    
    // Günlük özet için sorgu
    const dailyResponse = await assistant.query('', 'DAILY_PLAN');

    return NextResponse.json({
      success: true,
      quickSuggestions: [
        'Bugün ne yapmalıyım?',
        'Bu haftaki planım ne?',
        'İş yükümü analiz et',
        'Projelerimin durumu nedir?',
        'Bana öneri ver'
      ],
      dailySummary: {
        message: dailyResponse.message,
        taskCount: dailyResponse.dailyPlan?.tasks.length || 0,
        totalHours: dailyResponse.dailyPlan?.totalHours || 0,
        hasWarnings: (dailyResponse.warnings?.length || 0) > 0
      }
    });

  } catch (error) {
    console.error('AI Suggestions Error:', error);
    return NextResponse.json(
      { error: 'Öneriler yüklenemedi' },
      { status: 500 }
    );
  }
}

function generateConversationId(): string {
  return `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}
