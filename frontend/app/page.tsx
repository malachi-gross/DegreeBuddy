// app/page.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { CourseSearch } from './components/CourseSearch';

export default function HomePage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/courses?search=${encodeURIComponent(searchQuery)}`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">
          Welcome to UNC Course Planner
        </h1>
        <p className="text-xl text-gray-600">
          Search courses, check prerequisites, and plan your academic journey
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-6 mb-12">
        <div className="bg-white p-6 rounded-lg shadow-sm border">
          <h3 className="text-lg font-semibold mb-2 text-gray-400">Search Courses</h3>
          <p className="text-gray-600 mb-4">
            Find courses by name, code, or description
          </p>
          <a
            href="/courses"
            className="text-blue-600 hover:text-blue-700 font-medium"
          >
            Browse Courses →
          </a>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-sm border">
          <h3 className="text-lg font-semibold mb-2 text-gray-400">Check Prerequisites</h3>
          <p className="text-gray-600 mb-4">
            See what courses you need before enrolling
          </p>
          <a
            href="/courses"
            className="text-blue-600 hover:text-blue-700 font-medium"
          >
            View Prerequisites →
          </a>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-sm border">
          <h3 className="text-lg font-semibold mb-2 text-gray-400">Plan Your Schedule</h3>
          <p className="text-gray-600 mb-4">
            Build your semester schedule
          </p>
          <a
            href="/planner"
            className="text-blue-600 hover:text-blue-700 font-medium"
          >
            Start Planning →
          </a>
        </div>
      </div>

      <div className="bg-blue-50 p-8 rounded-lg">
        <h2 className="text-2xl font-bold mb-4 text-gray-700">Quick Course Search</h2>
        <CourseSearch />
      </div>
    </div>
  );
}