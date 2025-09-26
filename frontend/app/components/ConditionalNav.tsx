'use client';

import { usePathname } from 'next/navigation';

export default function ConditionalNav() {
  const pathname = usePathname();
  const isAdminPage = pathname?.startsWith('/admin');

  if (isAdminPage) {
    return null;
  }

  return (
    <nav className="bg-white shadow-sm border-b">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center space-x-8">
            <a href="/" className="text-xl font-bold text-blue-600">
              UNC Course Planner
            </a>
            <div className="hidden md:flex items-center space-x-4">
              <a href="/courses" className="text-gray-700 hover:text-blue-600">
                Courses
              </a>
              <a href="/programs" className="text-gray-700 hover:text-blue-600">
                Programs
              </a>
              <a href="/planner" className="text-gray-700 hover:text-blue-600">
                My Plan
              </a>
              <a href="/admin" className="text-gray-700 hover:text-blue-600">
                Admin
              </a>
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}