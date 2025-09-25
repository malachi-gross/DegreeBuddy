'use client';

import { useRouter, useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { adminProgramApi } from '../../../../../lib/admin-api';
import { ArrowLeft, Edit, AlertCircle, Loader2, GraduationCap, Clock, CheckCircle, BookOpen } from 'lucide-react';
import Link from 'next/link';

export default function ViewProgramPage() {
  const router = useRouter();
  const params = useParams();
  const programId = decodeURIComponent(params.programId as string);

  // Fetch program data
  const { data: program, isLoading, error } = useQuery({
    queryKey: ['admin-program', programId],
    queryFn: () => adminProgramApi.getById(programId),
  });

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center justify-center min-h-64">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          <span className="ml-2 text-gray-600">Loading program...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <div className="flex">
            <AlertCircle className="h-5 w-5 text-red-400" />
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">Error loading program</h3>
              <p className="mt-2 text-sm text-red-700">
                The program could not be loaded. Please try again or contact support if the problem persists.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!program) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-yellow-50 border border-yellow-200 rounded-md p-4">
          <div className="flex">
            <AlertCircle className="h-5 w-5 text-yellow-400" />
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">Program not found</h3>
              <p className="mt-2 text-sm text-yellow-700">
                The requested program could not be found.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => router.push('/admin/programs')}
              className="flex items-center text-gray-600 hover:text-gray-900"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back
            </button>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Program Details</h1>
              <p className="mt-2 text-gray-600">
                View comprehensive program information and requirements
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            <Link
              href={`/admin/programs/${programId}/edit`}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Edit className="w-4 h-4 mr-2" />
              Edit Program
            </Link>
          </div>
        </div>
      </div>

      {/* Program Overview Card */}
      <div className="bg-white rounded-lg shadow-sm border p-6 mb-8">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center space-x-3 mb-4">
              <div className="bg-blue-100 p-2 rounded-lg">
                <GraduationCap className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-gray-900">
                  {program.programName}
                </h2>
                <div className="flex items-center gap-2 mt-1">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium bg-blue-100 text-blue-800">
                    {program.programType}
                  </span>
                  {program.degreeType && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium bg-green-100 text-green-800">
                      {program.degreeType}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div className="flex items-center space-x-2">
                <BookOpen className="w-4 h-4 text-gray-500" />
                <span className="text-sm text-gray-600">Total Credits:</span>
                <span className="font-medium">{program.totalCreditsRequired}</span>
              </div>
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-gray-500" />
                <span className="text-sm text-gray-600">Status:</span>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${program.isActive
                    ? 'bg-green-100 text-green-800'
                    : 'bg-red-100 text-red-800'
                  }`}>
                  {program.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Program Description */}
      <div className="bg-white rounded-lg shadow-sm border p-6 mb-8">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Program Description</h3>
        <div className="prose max-w-none">
          <p className="text-gray-700 leading-relaxed">
            {program.description || 'No description provided.'}
          </p>
        </div>
      </div>

      {/* Program Requirements */}
      {program.sections && program.sections.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border p-6 mb-8">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Program Requirements</h3>
          <div className="space-y-4">
            {program.sections.map((section, index) => (
              <div key={section.id} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-lg font-medium text-gray-900">{section.title}</h4>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                    {section.sectionType}
                  </span>
                </div>
                <div className="text-sm text-gray-600">
                  {section.requirements?.length || 0} requirement(s) defined
                </div>
                {section.requirements && section.requirements.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {section.requirements.map((requirement, reqIndex) => (
                      <div key={requirement.id} className="bg-gray-50 rounded-md p-3">
                        <div className="font-medium text-gray-900 text-sm">
                          {requirement.name}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Program Metadata */}
      <div className="bg-white rounded-lg shadow-sm border p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Program Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Program ID</label>
            <p className="text-gray-900">{program.id}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Program Type</label>
            <p className="text-gray-900">{program.programType}</p>
          </div>
          {program.degreeType && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Degree Type</label>
              <p className="text-gray-900">{program.degreeType}</p>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Total Credits</label>
            <p className="text-gray-900">{program.totalCreditsRequired} {program.totalCreditsRequired === 1 ? 'Credit' : 'Credits'}</p>
          </div>
          {program.createdAt && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Created</label>
              <p className="text-gray-900">{new Date(program.createdAt).toLocaleDateString()}</p>
            </div>
          )}
          {program.updatedAt && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Last Updated</label>
              <p className="text-gray-900">{new Date(program.updatedAt).toLocaleDateString()}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}