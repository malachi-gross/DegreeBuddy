// API route to proxy UNC catalog requests (avoid CORS issues)
import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const { department, courseNumber } = await request.json();

    if (!department || !courseNumber) {
      return NextResponse.json(
        { error: 'Department and course number are required' },
        { status: 400 }
      );
    }

    // Clean up inputs
    const cleanDept = department.trim().toUpperCase();
    const cleanNumber = courseNumber.trim();

    // Construct the UNC catalog URL
    const searchQuery = `${cleanDept}+${cleanNumber}`;
    const catalogUrl = `https://catalog.unc.edu/search/?P=${searchQuery}`;

    console.log(`Proxying request to UNC catalog: ${catalogUrl}`);

    // Make the request from the server side (no CORS issues)
    const response = await fetch(catalogUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CourseDataFetcher/1.0)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const html = await response.text();

    // Parse the HTML response server-side
    const courseData = parseCourseHTML(html, cleanDept, cleanNumber);

    return NextResponse.json(courseData);

  } catch (error) {
    console.error('Error proxying UNC catalog request:', error);

    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Failed to fetch course data',
        found: false,
        department: '',
        courseNumber: '',
        courseName: '',
        courseDescription: '',
        credits: 3,
        gradingStatus: 'Letter Grade' as const,
        genEdFulfillments: []
      },
      { status: 500 }
    );
  }
}

// Helper function to extract all text content from HTML, including nested elements
function extractTextContent(htmlString: string): string {
  // Remove HTML tags but preserve the text content
  let text = htmlString.replace(/<[^>]*>/g, '');

  // Decode common HTML entities
  text = text.replace(/&nbsp;/g, ' ')
             .replace(/&amp;/g, '&')
             .replace(/&lt;/g, '<')
             .replace(/&gt;/g, '>')
             .replace(/&quot;/g, '"')
             .replace(/&#39;/g, "'")
             .replace(/&apos;/g, "'");

  // Clean up extra whitespace
  text = text.replace(/\s+/g, ' ').trim();

  return text;
}

// Server-side HTML parsing function
function parseCourseHTML(html: string, department: string, courseNumber: string) {
  try {
    // Use regex and string manipulation since we don't have DOM on server

    // Look for the course block
    const courseBlockMatch = html.match(/<div class="courseblock"[\s\S]*?<\/div>\s*<\/div>/);

    if (!courseBlockMatch) {
      return {
        department,
        courseNumber,
        courseName: '',
        courseDescription: '',
        credits: 3,
        gradingStatus: 'Letter Grade' as const,
        genEdFulfillments: [],
        found: false,
        error: 'Course not found in catalog'
      };
    }

    const courseBlock = courseBlockMatch[0];

    // Extract course name
    const titleMatch = courseBlock.match(/<span class="text detail-title[^"]*"[^>]*><strong>([^<]+)<\/strong>/);
    const courseName = titleMatch ? titleMatch[1].replace(/\.$/, '').trim() : '';

    // Extract credits
    const creditsMatch = courseBlock.match(/<span class="text detail-hours[^"]*"[^>]*><strong>([^<]+)<\/strong>/);
    const creditsText = creditsMatch ? creditsMatch[1] : '3 Credits.';
    const creditsNumberMatch = creditsText.match(/(\d+(?:\.\d+)?)/);
    const credits = creditsNumberMatch ? parseFloat(creditsNumberMatch[1]) : 3;

    // Extract description - capture the entire <p> element including nested HTML
    const descriptionMatch = courseBlock.match(/<p class="courseblockextra"[^>]*>([\s\S]*?)<\/p>/);
    const courseDescription = descriptionMatch ? extractTextContent(descriptionMatch[1]) : '';

    // Extract grading status - match the entire grading status section
    const gradingMatch = courseBlock.match(/<span class="text detail-grading_status[^"]*"[^>]*>[\s\S]*?<\/div>/);
    const gradingText = gradingMatch ? extractTextContent(gradingMatch[0]) : '';
    // Look for "Pass/Fail" anywhere in the text
    const gradingStatus = /pass\/fail/i.test(gradingText) ? 'Pass/Fail' as const : 'Letter Grade' as const;


    // Extract general education fulfillments
    const genEdFulfillments = extractGenEdFulfillments(courseBlock);

    return {
      department,
      courseNumber,
      courseName,
      courseDescription,
      credits,
      gradingStatus,
      genEdFulfillments,
      found: true
    };

  } catch (error) {
    console.error('Error parsing course HTML:', error);
    return {
      department,
      courseNumber,
      courseName: '',
      courseDescription: '',
      credits: 3,
      gradingStatus: 'Letter Grade' as const,
      genEdFulfillments: [],
      found: false,
      error: 'Error parsing course data'
    };
  }
}

// Extract general education fulfillments from course block HTML
function extractGenEdFulfillments(courseBlock: string): string[] {
  const genEdFulfillments: string[] = [];

  try {
    // Look for the gen ed pattern in detail-idea_action span and surrounding text
    // Pattern: IDEAs in Action Gen Ed: FC-QUANT, HI-INTERN, etc.
    // Capture everything until the next div or end of line to get full gen ed text including HTML tags
    const genEdMatch = courseBlock.match(/<span class="text detail-idea_action[^"]*"[^>]*>[\s\S]*?<\/span>[\s\S]*?(?=<\/div>|$)/);

    if (genEdMatch) {
      const genEdText = genEdMatch[0];

      // Extract all gen ed codes (they follow patterns like FC-QUANT, HI-INTERN, FY-WRITING, etc.)
      // Use global flag to find ALL occurrences, including those separated by "or", "and", etc.
      const genEdCodes = genEdText.match(/(FC-[A-Z]+|HI-[A-Z]+|FY-[A-Z]+|GLBL-[A-Z]+|RESEARCH|COMMBEYOND|INTERDISCI|LIFE-FIT|FAD)/g);

      if (genEdCodes) {

        // Validate against known gen ed fulfillments
        const validGenEds = [
          'FY-THRIVE', 'FY-DATA', 'FY-SEMINAR', 'FY-LAUNCH', 'FY-WRITING', 'GLBL-LANG',
          'FC-AESTH', 'FC-CREATE', 'FC-PAST', 'FC-VALUES', 'FC-GLOBAL', 'FC-NATSCI',
          'FC-POWER', 'FC-QUANT', 'FC-KNOWING', 'FC-LAB',
          'RESEARCH', 'HI-INTERN', 'HI-SERVICE', 'HI-PERFORM', 'HI-LEARNTA', 'HI-GENERAL',
          'HI-COIL', 'COMMBEYOND', 'INTERDISCI', 'LIFE-FIT', 'FAD'
        ];

        genEdCodes.forEach(code => {
          if (validGenEds.includes(code) && !genEdFulfillments.includes(code)) {
            genEdFulfillments.push(code);
          }
        });
      }
    } else {
      // Alternative pattern: Look for any text containing gen ed codes
      const alternativeMatches = courseBlock.match(/(FC-[A-Z]+|HI-[A-Z]+|FY-[A-Z]+|GLBL-[A-Z]+|RESEARCH|COMMBEYOND|INTERDISCI|LIFE-FIT|FAD)/g);

      if (alternativeMatches) {

        const validGenEds = [
          'FY-THRIVE', 'FY-DATA', 'FY-SEMINAR', 'FY-LAUNCH', 'FY-WRITING', 'GLBL-LANG',
          'FC-AESTH', 'FC-CREATE', 'FC-PAST', 'FC-VALUES', 'FC-GLOBAL', 'FC-NATSCI',
          'FC-POWER', 'FC-QUANT', 'FC-KNOWING', 'FC-LAB',
          'RESEARCH', 'HI-INTERN', 'HI-SERVICE', 'HI-PERFORM', 'HI-LEARNTA', 'HI-GENERAL',
          'HI-COIL', 'COMMBEYOND', 'INTERDISCI', 'LIFE-FIT', 'FAD'
        ];

        alternativeMatches.forEach(code => {
          if (validGenEds.includes(code) && !genEdFulfillments.includes(code)) {
            genEdFulfillments.push(code);
          }
        });
      }
    }

    return genEdFulfillments;

  } catch (error) {
    console.error('Error extracting gen ed fulfillments:', error);
    return [];
  }
}