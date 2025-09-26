'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  BookOpen,
  GraduationCap,
  Settings,
  Users,
  BarChart3,
  Menu,
  X,
  ChevronLeft,
  Activity,
  Award
} from 'lucide-react';

const navigation = [
  { name: 'Dashboard', href: '/admin', icon: Home },
  {
    name: 'Courses',
    icon: BookOpen,
    children: [
      { name: 'All Courses', href: '/admin/courses' },
      { name: 'Create Course', href: '/admin/courses/new' },
    ]
  },
  {
    name: 'Programs',
    icon: GraduationCap,
    children: [
      { name: 'All Programs', href: '/admin/programs' },
      { name: 'Create Program', href: '/admin/programs/new' },
    ]
  },
  {
    name: 'General Education',
    icon: Award,
    children: [
      { name: 'All Requirements', href: '/admin/gen-ed' },
      { name: 'Create Requirement', href: '/admin/gen-ed/new' },
    ]
  },
  { name: 'Activity', href: '/admin/activity', icon: Activity },
];

interface AdminLayoutProps {
  children: React.ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();

  // Set body background color for overscroll behavior
  useEffect(() => {
    // Apply background color to body and html elements
    document.body.style.backgroundColor = '#f9fafb';
    document.documentElement.style.backgroundColor = '#f9fafb';

    // Cleanup function to reset on unmount
    return () => {
      document.body.style.backgroundColor = '';
      document.documentElement.style.backgroundColor = '';
    };
  }, []);

  const isActive = (href: string) => {
    if (href === '/admin') {
      return pathname === '/admin';
    }
    // For exact matching of navigation items
    if (href === '/admin/courses' || href === '/admin/programs' || href === '/admin/gen-ed') {
      return pathname === href;
    }
    // For child pages, match the specific route
    return pathname === href;
  };

  return (
    <div className="min-h-screen bg-gray-50" style={{ minHeight: '100vh', backgroundColor: '#f9fafb' }}>
      {/* Header */}
      <header className="bg-white shadow-sm border-b fixed top-0 left-0 right-0 z-40">
        <div className="flex items-center justify-between px-4 py-4">
          <div className="flex items-center">
            <button
              type="button"
              className="lg:hidden p-2 rounded-md text-gray-600 hover:text-gray-900 hover:bg-gray-100"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-6 h-6" />
            </button>
            <div className="flex items-center ml-4 lg:ml-0">
              <Link href="/" className="flex items-center text-blue-600 hover:text-blue-700">
                <ChevronLeft className="w-5 h-5 mr-1" />
                <span className="text-sm font-medium">Back to Site</span>
              </Link>
              <div className="ml-6 border-l border-gray-300 pl-6">
                <h1 className="text-xl font-bold text-gray-900">Pathfinder Manager</h1>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            <div className="text-sm text-gray-600">
              Admin Dashboard
            </div>
          </div>
        </div>
      </header>

      {/* Add top padding to account for fixed header */}
      <div className="pt-20">
        <div className="flex">
          {/* Mobile sidebar */}
          <div className={`fixed inset-0 z-50 lg:hidden ${sidebarOpen ? 'block' : 'hidden'}`}>
            <div className="fixed inset-0 bg-gray-600 bg-opacity-75" onClick={() => setSidebarOpen(false)} />
            <div className="fixed inset-y-0 left-0 flex w-64 flex-col bg-white">
              <div className="flex items-center justify-between px-4 py-4 border-b">
                <h2 className="text-lg font-semibold text-gray-900">Navigation</h2>
                <button
                  type="button"
                  className="p-2 rounded-md text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                  onClick={() => setSidebarOpen(false)}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 px-4 py-4 space-y-2">
                {navigation.map((item) => (
                  <div key={item.name}>
                    {item.children ? (
                      <div>
                        <div className="flex items-center px-3 py-2 text-sm font-medium text-gray-700">
                          <item.icon className="w-5 h-5 mr-3" />
                          {item.name}
                        </div>
                        <div className="ml-8 space-y-1">
                          {item.children.map((child) => (
                            <Link
                              key={child.name}
                              href={child.href}
                              className={`block px-3 py-2 text-sm rounded-md transition-colors ${isActive(child.href)
                                ? 'bg-blue-100 text-blue-700'
                                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                                }`}
                              onClick={() => setSidebarOpen(false)}
                            >
                              {child.name}
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <Link
                        href={item.href!}
                        className={`flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${isActive(item.href!)
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100'
                          }`}
                        onClick={() => setSidebarOpen(false)}
                      >
                        <item.icon className="w-5 h-5 mr-3" />
                        {item.name}
                      </Link>
                    )}
                  </div>
                ))}
              </nav>
            </div>
          </div>

          {/* Desktop sidebar */}
          <div className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:top-0 z-30">
            {/* Spacer for header */}
            <div className="h-20 bg-white border-r border-gray-200"></div>
            <div className="flex flex-col flex-grow bg-white border-r border-gray-200 pt-5 pb-4 overflow-y-auto">
              <nav className="flex-1 px-4 space-y-2">
                {navigation.map((item) => (
                  <div key={item.name}>
                    {item.children ? (
                      <div>
                        <div className="flex items-center px-3 py-2 text-sm font-medium text-gray-700">
                          <item.icon className="w-5 h-5 mr-3" />
                          {item.name}
                        </div>
                        <div className="ml-8 space-y-1">
                          {item.children.map((child) => (
                            <Link
                              key={child.name}
                              href={child.href}
                              className={`block px-3 py-2 text-sm rounded-md transition-colors ${isActive(child.href)
                                ? 'bg-blue-100 text-blue-700'
                                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                                }`}
                            >
                              {child.name}
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <Link
                        href={item.href!}
                        className={`flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${isActive(item.href!)
                          ? 'bg-blue-100 text-blue-700'
                          : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100'
                          }`}
                      >
                        <item.icon className="w-5 h-5 mr-3" />
                        {item.name}
                      </Link>
                    )}
                  </div>
                ))}
              </nav>
            </div>
          </div>

          {/* Main content */}
          <div className="lg:pl-64 flex-1">
            <main>
              {children}
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}