// UNC Catalog API for scraping course information
import axios from 'axios';
import type { GenEdFulfillment } from '../types/admin';

export interface UNCCourseData {
  department: string;
  courseNumber: string;
  courseName: string;
  courseDescription: string;
  credits: number;
  gradingStatus: 'Letter Grade' | 'Pass/Fail';
  genEdFulfillments: GenEdFulfillment[];
  found: boolean;
  error?: string;
}


// Fetch course data from UNC catalog via our backend proxy
export const fetchUNCCourseData = async (department: string, courseNumber: string): Promise<UNCCourseData> => {
  try {
    // Clean up inputs
    const cleanDept = department.trim().toUpperCase();
    const cleanNumber = courseNumber.trim();

    if (!cleanDept || !cleanNumber) {
      throw new Error('Department and course number are required');
    }

    console.log(`Fetching course data for: ${cleanDept} ${cleanNumber}`);

    // Use our backend proxy to avoid CORS issues
    const response = await axios.post('/api/unc-catalog', {
      department: cleanDept,
      courseNumber: cleanNumber
    }, {
      timeout: 15000 // 15 second timeout
    });

    if (response.status !== 200) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const courseData = response.data as UNCCourseData;

    if (!courseData.found) {
      console.warn(`Course ${cleanDept} ${cleanNumber} not found in catalog`);
    }

    return courseData;

  } catch (error) {
    console.error('Error fetching UNC course data:', error);

    // Return a fallback response with error information
    return {
      department,
      courseNumber,
      courseName: '',
      courseDescription: '',
      credits: 3,
      gradingStatus: 'Letter Grade',
      genEdFulfillments: [],
      found: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};

// Alternative implementation using a CORS proxy (if needed)
export const fetchUNCCourseDataWithProxy = async (department: string, courseNumber: string): Promise<UNCCourseData> => {
  try {
    const cleanDept = department.trim().toUpperCase();
    const cleanNumber = courseNumber.trim();

    if (!cleanDept || !cleanNumber) {
      throw new Error('Department and course number are required');
    }

    // Use our backend as a proxy to avoid CORS issues
    const response = await axios.post('/api/unc-catalog/fetch', {
      department: cleanDept,
      courseNumber: cleanNumber
    });

    return response.data;

  } catch (error) {
    console.error('Error fetching UNC course data via proxy:', error);

    return {
      department,
      courseNumber,
      courseName: '',
      courseDescription: '',
      credits: 3,
      gradingStatus: 'Letter Grade',
      genEdFulfillments: [],
      found: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
};