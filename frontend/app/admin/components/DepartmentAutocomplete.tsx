'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { departmentApi } from '@/lib/api';

interface DepartmentAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  placeholder?: string;
  className?: string;
}

export default function DepartmentAutocomplete({
  value,
  onChange,
  onBlur,
  error,
  placeholder = "e.g., COMP, MATH, HIST",
  className = ""
}: DepartmentAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Fetch departments
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentApi.getPublicDepartments(),
  });

  // Convert departments to array of codes for compatibility
  const departmentCodes = useMemo(() =>
    departments.map(dept => dept.code),
    [departments]
  );

  // Memoize filtered departments to prevent infinite re-renders
  const filteredDepartments = useMemo(() => {
    if (value.trim()) {
      return departmentCodes.filter(dept =>
        dept.toLowerCase().startsWith(value.toLowerCase())
      );
    } else {
      return departmentCodes.slice(0, 10); // Show first 10
    }
  }, [value, departmentCodes]);

  // Reset highlighted index when value changes
  useEffect(() => {
    setHighlightedIndex(-1);
  }, [value]);

  useEffect(() => {
    // Close dropdown when clicking outside
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value.toUpperCase();
    onChange(newValue);
    setIsOpen(true);
  };

  const handleInputFocus = () => {
    setIsOpen(true);
  };

  const handleInputBlur = () => {
    // Delay closing to allow for option selection
    setTimeout(() => {
      setIsOpen(false);
      onBlur?.();
    }, 150);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
        return;
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex(prev =>
          prev < filteredDepartments.length - 1 ? prev + 1 : prev
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex(prev => prev > 0 ? prev - 1 : -1);
        break;
      case 'Enter':
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < filteredDepartments.length) {
          handleSelectDepartment(filteredDepartments[highlightedIndex]);
        }
        break;
      case 'Escape':
        setIsOpen(false);
        inputRef.current?.blur();
        break;
    }
  };

  const handleSelectDepartment = (department: string) => {
    onChange(department);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onBlur={handleInputBlur}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm px-3 pr-10 ${className}`}
          autoComplete="off"
        />
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-auto"
          tabIndex={-1}
        >
          <ChevronDown
            className={`w-4 h-4 text-gray-400 transition-transform ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {error && (
        <p className="mt-1 text-sm text-red-600">{error}</p>
      )}

      {isOpen && (
        <div
          ref={dropdownRef}
          className="absolute z-20 mt-1 w-full bg-white shadow-lg rounded-md border border-gray-300 max-h-60 overflow-y-auto"
        >
          {filteredDepartments.length > 0 ? (
            <>
              {filteredDepartments.map((department, index) => (
                <button
                  key={department}
                  type="button"
                  onClick={() => handleSelectDepartment(department)}
                  className={`w-full text-left px-4 py-2 text-sm hover:bg-blue-50 transition-colors ${
                    index === highlightedIndex
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-gray-900'
                  } ${
                    value === department
                      ? 'bg-blue-100 text-blue-800 font-medium'
                      : ''
                  }`}
                >
                  {department}
                </button>
              ))}
              {value && !departmentCodes.includes(value) && (
                <div className="px-4 py-2 text-sm text-gray-500 border-t">
                  Press Enter to use &quot;{value}&quot;
                </div>
              )}
            </>
          ) : (
            <div className="px-4 py-3 text-sm text-gray-500">
              No departments found
            </div>
          )}
        </div>
      )}
    </div>
  );
}