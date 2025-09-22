'use client';

import { Users, BookOpen, GraduationCap, Plus, BarChart3, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { adminStatsApi } from '../../lib/admin-api';

export default function AdminDashboard() {
  // Fetch real statistics from the API
  const { data: courseStats } = useQuery({
    queryKey: ['admin-course-stats'],
    queryFn: adminStatsApi.getCourseStats,
  });

  const { data: programStats } = useQuery({
    queryKey: ['admin-program-stats'],
    queryFn: adminStatsApi.getProgramStats,
  });

  const stats = [
    {
      name: 'Total Courses',
      value: courseStats?.total?.toLocaleString() || <Loader2 className="w-5 h-5 animate-spin" />,
      icon: BookOpen,
      color: 'bg-blue-500'
    },
    {
      name: 'Total Programs',
      value: programStats?.total?.toLocaleString() || <Loader2 className="w-5 h-5 animate-spin" />,
      icon: GraduationCap,
      color: 'bg-green-500'
    },
    {
      name: 'Departments',
      value: courseStats?.departments?.toLocaleString() || <Loader2 className="w-5 h-5 animate-spin" />,
      icon: BarChart3,
      color: 'bg-purple-500'
    },
    {
      name: 'Active Courses',
      value: courseStats?.active?.toLocaleString() || <Loader2 className="w-5 h-5 animate-spin" />,
      icon: BookOpen,
      color: 'bg-orange-500'
    },
  ];

  const quickActions = [
    {
      title: 'Create New Course',
      description: 'Add a new course with prerequisites and gen-ed fulfillments',
      href: '/admin/courses/new',
      icon: BookOpen,
      color: 'bg-blue-50 hover:bg-blue-100 border-blue-200',
      textColor: 'text-blue-700',
    },
    {
      title: 'Create New Program',
      description: 'Design a major or minor',
      href: '/admin/programs/new',
      icon: GraduationCap,
      color: 'bg-green-50 hover:bg-green-100 border-green-200',
      textColor: 'text-green-700',
    },
    {
      title: 'Manage Courses',
      description: 'View, edit, and organize existing courses',
      href: '/admin/courses',
      icon: BookOpen,
      color: 'bg-purple-50 hover:bg-purple-100 border-purple-200',
      textColor: 'text-purple-700',
    },
    {
      title: 'Manage Programs',
      description: 'Edit program requirements and structure',
      href: '/admin/programs',
      icon: GraduationCap,
      color: 'bg-orange-50 hover:bg-orange-100 border-orange-200',
      textColor: 'text-orange-700',
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Pathfinder Manager</h1>
        <p className="mt-2 text-gray-600">
          Manage courses, programs, and academic requirements for your institution
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {stats.map((stat) => (
          <div key={stat.name} className="bg-white rounded-lg shadow-sm border p-6">
            <div className="flex items-center">
              <div className={`${stat.color} p-3 rounded-lg`}>
                <stat.icon className="w-6 h-6 text-white" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{stat.name}</p>
                <div className="text-2xl font-bold text-gray-900">
                  {typeof stat.value === 'string' ? stat.value : stat.value}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="mb-8">
        <h2 className="text-xl font-semibold text-gray-900 mb-6">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {quickActions.map((action) => (
            <Link
              key={action.title}
              href={action.href}
              className={`${action.color} border rounded-lg p-6 transition-colors`}
            >
              <div className="flex items-start">
                <div className={`${action.textColor} p-2 rounded-lg bg-white`}>
                  <action.icon className="w-6 h-6" />
                </div>
                <div className="ml-4">
                  <h3 className={`text-lg font-semibold ${action.textColor}`}>
                    {action.title}
                  </h3>
                  <p className="mt-1 text-sm text-gray-600">{action.description}</p>
                </div>
                <Plus className={`ml-auto w-5 h-5 ${action.textColor}`} />
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-lg shadow-sm border">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Recent Activity</h2>
        </div>
        <div className="p-6">
          <div className="space-y-4">
            <div className="flex items-center py-3">
              <div className="bg-blue-100 p-2 rounded-lg">
                <BookOpen className="w-4 h-4 text-blue-600" />
              </div>
              <div className="ml-4 flex-1">
                <p className="text-sm font-medium text-gray-900">
                  COMP 550 "Algorithms and Analysis" was created
                </p>
                <p className="text-sm text-gray-500">2 hours ago</p>
              </div>
            </div>
            <div className="flex items-center py-3">
              <div className="bg-green-100 p-2 rounded-lg">
                <GraduationCap className="w-4 h-4 text-green-600" />
              </div>
              <div className="ml-4 flex-1">
                <p className="text-sm font-medium text-gray-900">
                  Computer Science Major requirements updated
                </p>
                <p className="text-sm text-gray-500">1 day ago</p>
              </div>
            </div>
            <div className="flex items-center py-3">
              <div className="bg-purple-100 p-2 rounded-lg">
                <BookOpen className="w-4 h-4 text-purple-600" />
              </div>
              <div className="ml-4 flex-1">
                <p className="text-sm font-medium text-gray-900">
                  MATH 232 prerequisites updated
                </p>
                <p className="text-sm text-gray-500">3 days ago</p>
              </div>
            </div>
          </div>
          <div className="mt-6">
            <Link
              href="/admin/activity"
              className="text-blue-600 hover:text-blue-700 text-sm font-medium"
            >
              View all activity →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}