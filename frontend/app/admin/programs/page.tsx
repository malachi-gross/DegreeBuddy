'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import type { AdminProgram, ProgramSearchFilters } from '../../../types/admin';
import {
  Search,
  Plus,
  Filter,
  Edit,
  Trash2,
  Eye,
  GraduationCap,
  Users,
  BookOpen,
  Clock,
  Download,
  Upload,
  Star,
  Copy
} from 'lucide-react';

// Mock data - replace with actual API calls
const mockPrograms: AdminProgram[] = [
  {
    id: 'comp-sci-major',
    programName: 'Computer Science',
    programType: 'Major',
    degreeType: 'B.S.',
    description: 'A comprehensive program covering algorithms, software engineering, and systems programming.',
    totalCreditsRequired: 120,
    sections: [
      {
        id: 'gateway',
        sectionType: 'Gateway Requirements',
        title: 'Gateway Requirements',
        description: 'Foundation courses for the major',
        rules: [],
        isRequired: true
      },
      {
        id: 'core',
        sectionType: 'Core Requirements',
        title: 'Core Requirements',
        description: 'Core computer science courses',
        rules: [],
        isRequired: true
      }
    ],
    isActive: true,
    createdAt: '2024-01-15',
    updatedAt: '2024-02-01'
  },
  {
    id: 'math-minor',
    programName: 'Mathematics',
    programType: 'Minor',
    degreeType: null,
    description: 'A minor program providing fundamental mathematical skills.',
    totalCreditsRequired: 18,
    sections: [
      {
        id: 'core',
        sectionType: 'Core Requirements',
        title: 'Core Mathematics',
        description: 'Essential mathematics courses',
        rules: [],
        isRequired: true
      }
    ],
    isActive: true,
    createdAt: '2024-01-10',
    updatedAt: '2024-01-25'
  },
  {
    id: 'data-science-cert',
    programName: 'Data Science Certificate',
    programType: 'Certificate',
    degreeType: null,
    description: 'Professional certificate in data science and analytics.',
    totalCreditsRequired: 15,
    sections: [
      {
        id: 'foundation',
        sectionType: 'Gateway Requirements',
        title: 'Foundation Courses',
        description: 'Statistical and programming foundations',
        rules: [],
        isRequired: true
      }
    ],
    isActive: true,
    createdAt: '2024-01-05',
    updatedAt: '2024-01-30'
  },
  {
    id: 'old-english',
    programName: 'Old English Literature',
    programType: 'Major',
    degreeType: 'B.A.',
    description: 'Study of English literature from historical periods.',
    totalCreditsRequired: 120,
    sections: [],
    isActive: false,
    createdAt: '2023-12-01',
    updatedAt: '2024-01-15'
  }
];

export default function ProgramsManagementPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<ProgramSearchFilters>({});
  const [showFilters, setShowFilters] = useState(false);
  const [selectedPrograms, setSelectedPrograms] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'name' | 'type' | 'updated' | 'credits'>('updated');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Filter and sort programs
  const filteredPrograms = useMemo(() => {
    let filtered = mockPrograms.filter(program => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        if (!program.programName.toLowerCase().includes(query)) {
          return false;
        }
      }

      // Program type filter
      if (filters.programType && program.programType !== filters.programType) {
        return false;
      }

      // Degree type filter
      if (filters.degreeType && program.degreeType !== filters.degreeType) {
        return false;
      }

      // Credits filter
      if (filters.minCredits && program.totalCreditsRequired < filters.minCredits) {
        return false;
      }
      if (filters.maxCredits && program.totalCreditsRequired > filters.maxCredits) {
        return false;
      }

      return true;
    });

    // Sort programs
    filtered.sort((a, b) => {
      let comparison = 0;

      switch (sortBy) {
        case 'name':
          comparison = a.programName.localeCompare(b.programName);
          break;
        case 'type':
          comparison = a.programType.localeCompare(b.programType);
          break;
        case 'credits':
          comparison = a.totalCreditsRequired - b.totalCreditsRequired;
          break;
        case 'updated':
          comparison = new Date(a.updatedAt || '').getTime() - new Date(b.updatedAt || '').getTime();
          break;
      }

      return sortOrder === 'asc' ? comparison : -comparison;
    });

    return filtered;
  }, [searchQuery, filters, sortBy, sortOrder]);

  const handleSelectProgram = (programId: string) => {
    setSelectedPrograms(prev =>
      prev.includes(programId)
        ? prev.filter(id => id !== programId)
        : [...prev, programId]
    );
  };

  const handleSelectAll = () => {
    setSelectedPrograms(
      selectedPrograms.length === filteredPrograms.length
        ? []
        : filteredPrograms.map(program => program.id!)
    );
  };

  const handleBulkAction = (action: 'activate' | 'deactivate' | 'delete' | 'duplicate') => {
    console.log(`Bulk ${action} on programs:`, selectedPrograms);
    // Implement bulk actions
    setSelectedPrograms([]);
  };

  const stats = {
    total: mockPrograms.length,
    active: mockPrograms.filter(p => p.isActive).length,
    inactive: mockPrograms.filter(p => !p.isActive).length,
    majors: mockPrograms.filter(p => p.programType === 'Major').length,
    minors: mockPrograms.filter(p => p.programType === 'Minor').length,
    certificates: mockPrograms.filter(p => p.programType === 'Certificate').length
  };

  const getProgramTypeColor = (type: string) => {
    switch (type) {
      case 'Major': return 'bg-blue-100 text-blue-800';
      case 'Minor': return 'bg-green-100 text-green-800';
      case 'Certificate': return 'bg-purple-100 text-purple-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Program Management</h1>
            <p className="text-gray-600 mt-1">
              Manage academic programs, majors, minors, and certificates
            </p>
          </div>
          <div className="flex items-center space-x-3">
            <button className="flex items-center px-4 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
              <Upload className="w-4 h-4 mr-2" />
              Import
            </button>
            <button className="flex items-center px-4 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50">
              <Download className="w-4 h-4 mr-2" />
              Export
            </button>
            <Link
              href="/admin/programs/new"
              className="flex items-center px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700"
            >
              <Plus className="w-4 h-4 mr-2" />
              New Program
            </Link>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-6 gap-4 mt-6">
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <GraduationCap className="w-8 h-8 text-blue-500" />
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-600">Total Programs</p>
                <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-600">Active</p>
                <p className="text-2xl font-bold text-gray-900">{stats.active}</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <Star className="w-8 h-8 text-blue-500" />
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-600">Majors</p>
                <p className="text-2xl font-bold text-gray-900">{stats.majors}</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <BookOpen className="w-8 h-8 text-green-500" />
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-600">Minors</p>
                <p className="text-2xl font-bold text-gray-900">{stats.minors}</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
                <GraduationCap className="w-5 h-5 text-purple-600" />
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-600">Certificates</p>
                <p className="text-2xl font-bold text-gray-900">{stats.certificates}</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-lg border p-4">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                <div className="w-3 h-3 bg-gray-500 rounded-full"></div>
              </div>
              <div className="ml-3">
                <p className="text-sm font-medium text-gray-600">Inactive</p>
                <p className="text-2xl font-bold text-gray-900">{stats.inactive}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="bg-white rounded-lg border p-6 mb-6">
        <div className="flex items-center space-x-4 mb-4">
          <div className="flex-1 relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search programs by name..."
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500"
            />
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center px-4 py-2 text-sm border rounded-md transition-colors ${
              showFilters || Object.keys(filters).length > 0
                ? 'bg-blue-50 text-blue-700 border-blue-300'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            <Filter className="w-4 h-4 mr-2" />
            Filters
          </button>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4 border-t">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Program Type
              </label>
              <select
                value={filters.programType || ''}
                onChange={(e) => setFilters(prev => ({ ...prev, programType: e.target.value as any || undefined }))}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              >
                <option value="">All Types</option>
                <option value="Major">Major</option>
                <option value="Minor">Minor</option>
                <option value="Certificate">Certificate</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Degree Type
              </label>
              <select
                value={filters.degreeType || ''}
                onChange={(e) => setFilters(prev => ({ ...prev, degreeType: e.target.value as any || undefined }))}
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              >
                <option value="">Any Degree</option>
                <option value="B.A.">Bachelor of Arts</option>
                <option value="B.S.">Bachelor of Science</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Min Credits
              </label>
              <input
                type="number"
                value={filters.minCredits || ''}
                onChange={(e) => setFilters(prev => ({ ...prev, minCredits: e.target.value ? Number(e.target.value) : undefined }))}
                placeholder="e.g., 15"
                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm"
              />
            </div>
            <div className="flex items-end">
              <button
                onClick={() => setFilters({})}
                className="w-full px-3 py-2 text-sm text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
              >
                Clear Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bulk Actions */}
      {selectedPrograms.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-blue-900">
              {selectedPrograms.length} program(s) selected
            </span>
            <div className="flex space-x-2">
              <button
                onClick={() => handleBulkAction('duplicate')}
                className="px-3 py-1 text-sm text-blue-700 bg-blue-100 rounded hover:bg-blue-200"
              >
                <Copy className="w-3 h-3 inline mr-1" />
                Duplicate
              </button>
              <button
                onClick={() => handleBulkAction('activate')}
                className="px-3 py-1 text-sm text-green-700 bg-green-100 rounded hover:bg-green-200"
              >
                Activate
              </button>
              <button
                onClick={() => handleBulkAction('deactivate')}
                className="px-3 py-1 text-sm text-yellow-700 bg-yellow-100 rounded hover:bg-yellow-200"
              >
                Deactivate
              </button>
              <button
                onClick={() => handleBulkAction('delete')}
                className="px-3 py-1 text-sm text-red-700 bg-red-100 rounded hover:bg-red-200"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Programs Grid */}
      <div className="bg-white rounded-lg border overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b">
          <div className="flex items-center space-x-4">
            <label className="flex items-center">
              <input
                type="checkbox"
                checked={selectedPrograms.length === filteredPrograms.length && filteredPrograms.length > 0}
                onChange={handleSelectAll}
                className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
              />
              <span className="ml-2 text-sm text-gray-700">Select All</span>
            </label>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-sm text-gray-500">
              {filteredPrograms.length} of {mockPrograms.length} programs
            </span>
            <select
              value={`${sortBy}-${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split('-');
                setSortBy(field as any);
                setSortOrder(order as any);
              }}
              className="text-sm border-gray-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500"
            >
              <option value="updated-desc">Recently Updated</option>
              <option value="updated-asc">Oldest Updated</option>
              <option value="name-asc">Name A-Z</option>
              <option value="name-desc">Name Z-A</option>
              <option value="type-asc">Type A-Z</option>
              <option value="credits-asc">Credits Low-High</option>
              <option value="credits-desc">Credits High-Low</option>
            </select>
          </div>
        </div>

        {filteredPrograms.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 p-6">
            {filteredPrograms.map((program) => (
              <div
                key={program.id}
                className="border border-gray-200 rounded-lg p-6 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center space-x-3">
                    <input
                      type="checkbox"
                      checked={selectedPrograms.includes(program.id!)}
                      onChange={() => handleSelectProgram(program.id!)}
                      className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                    />
                    <div className="flex items-center space-x-2">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getProgramTypeColor(program.programType)}`}>
                        {program.programType}
                      </span>
                      {program.degreeType && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800">
                          {program.degreeType}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={`w-2 h-2 rounded-full ${program.isActive ? 'bg-green-500' : 'bg-gray-400'}`} />
                </div>

                <div className="mb-4">
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">
                    {program.programName}
                  </h3>
                  <p className="text-sm text-gray-600 line-clamp-3">
                    {program.description}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
                  <div>
                    <span className="text-gray-500">Credits:</span>
                    <div className="font-medium">{program.totalCreditsRequired}</div>
                  </div>
                  <div>
                    <span className="text-gray-500">Sections:</span>
                    <div className="font-medium">{program.sections.length}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-sm text-gray-500 mb-4">
                  <div className="flex items-center">
                    <Clock className="w-3 h-3 mr-1" />
                    Updated {new Date(program.updatedAt || '').toLocaleDateString()}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                  <div className="flex space-x-2">
                    <Link
                      href={`/programs/${program.id}`}
                      className="text-blue-600 hover:text-blue-900"
                      title="View program"
                    >
                      <Eye className="w-4 h-4" />
                    </Link>
                    <Link
                      href={`/admin/programs/${program.id}/edit`}
                      className="text-gray-600 hover:text-gray-900"
                      title="Edit program"
                    >
                      <Edit className="w-4 h-4" />
                    </Link>
                    <button
                      className="text-blue-600 hover:text-blue-900"
                      title="Duplicate program"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      className="text-red-600 hover:text-red-900"
                      title="Delete program"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded ${
                    program.isActive
                      ? 'bg-green-100 text-green-800'
                      : 'bg-gray-100 text-gray-800'
                  }`}>
                    {program.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <GraduationCap className="w-12 h-12 mx-auto text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No programs found</h3>
            <p className="text-gray-500">
              {searchQuery || Object.keys(filters).length > 0
                ? 'Try adjusting your search or filters'
                : 'Get started by creating your first program'
              }
            </p>
            {!searchQuery && Object.keys(filters).length === 0 && (
              <Link
                href="/admin/programs/new"
                className="mt-4 inline-flex items-center px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700"
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Program
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}