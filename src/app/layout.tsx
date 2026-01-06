import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { AuthProvider } from '@/contexts/AuthContext'
import { AIAssistantChat } from '@/components/AIAssistantChat'

const inter = Inter({
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Temsada Batarya Üretim Departmanı',
  description: 'Batarya üretim departmanı proje yönetim sistemi',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang='tr'>
      <body className={`${inter.className} antialiased`}>
        <AuthProvider>
          {children}
          <AIAssistantChat />
        </AuthProvider>
      </body>
    </html>
  )
}
