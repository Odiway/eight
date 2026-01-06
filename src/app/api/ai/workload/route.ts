// AI İş Yükü Analizi API Endpoint
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import jwt from 'jsonwebtoken';
import { createAIAssistant } from '@/lib/ai';

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

interface JWTPayload {
  userId: string;
  role: 'ADMIN' | 'USER';
}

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

// İş yükü analizi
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
    const response = await assistant.query('İş yükümü analiz et', 'WORKLOAD_ANALYSIS');

    return NextResponse.json({
      success: true,
      message: response.message,
      suggestions: response.suggestions,
      warnings: response.warnings
    });

  } catch (error) {
    console.error('Workload Analysis Error:', error);
    return NextResponse.json(
      { error: 'İş yükü analizi yapılamadı' },
      { status: 500 }
    );
  }
}
