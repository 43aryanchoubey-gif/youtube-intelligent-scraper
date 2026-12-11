import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { Sidebar } from '@/components/layout/Sidebar'
import { Header } from '@/components/layout/Header'
import { Providers } from '@/components/Providers'
import { SidebarProvider } from '@/components/layout/SidebarContext'
import { MobileBackdrop } from '@/components/layout/MobileBackdrop'
import { CommandPalette } from '@/components/CommandPalette'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'YouTube Intelligent Scraper',
  description: 'AI-powered YouTube channel analysis and recommendations',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.className} bg-background text-foreground antialiased`}>
        <Providers>
          <SidebarProvider>
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <MobileBackdrop />
              <CommandPalette />
              <div className="flex-1 flex flex-col overflow-hidden min-w-0">
                <Header />
                <main className="flex-1 overflow-y-auto overflow-x-hidden">
                  {children}
                </main>
              </div>
            </div>
          </SidebarProvider>
        </Providers>
      </body>
    </html>
  )
}
