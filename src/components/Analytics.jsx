import { useState, useEffect } from 'react'
import { realtimeDb } from '../firebase'
import { ref, get, onValue, off } from 'firebase/database'
import { MapContainer, TileLayer, Marker, Popup, CircleMarker, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.heat'
import './Analytics.css'
import './Heatmap.css'
import AnalyticsDashboard from './AnalyticsDashboard'

// Add CSS animation for loading spinner
const spinAnimation = `
@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
`

// Inject the CSS animation
if (typeof document !== 'undefined') {
  const style = document.createElement('style')
  style.textContent = spinAnimation
  document.head.appendChild(style)
}

// Fix for default markers in react-leaflet
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
})

// HeatmapLayer component
function HeatmapLayer({ data, intensity, radius }) {
  const map = useMap()
  
  useEffect(() => {
    if (!data || data.length === 0) return
    
    // Create heatmap layer with increased opacity
    const heatmapLayer = L.heatLayer(data, {
      radius: radius,
      blur: 15,
      maxZoom: 17,
      max: 1.0,
      gradient: {
        0.0: 'rgba(0, 0, 255, 0.3)',      // Blue with opacity
        0.2: 'rgba(0, 255, 255, 0.4)',    // Cyan with opacity
        0.4: 'rgba(0, 255, 0, 0.5)',       // Lime with opacity
        0.6: 'rgba(255, 255, 0, 0.6)',    // Yellow with opacity
        0.8: 'rgba(255, 165, 0, 0.7)',    // Orange with opacity
        1.0: 'rgba(255, 0, 0, 0.8)'       // Red with opacity
      }
    }).addTo(map)
    
    return () => {
      map.removeLayer(heatmapLayer)
    }
  }, [data, intensity, radius, map])
  
  return null
}

function Analytics() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [crimeTypes, setCrimeTypes] = useState([])
  const [locations, setLocations] = useState([])
  const [selectedCrimeType, setSelectedCrimeType] = useState('')
  const [selectedLocation, setSelectedLocation] = useState('')
  const [selectedMonths, setSelectedMonths] = useState(12)
  const [systemMetrics, setSystemMetrics] = useState({
    totalUsers: 0,
    activeUsers: 0,
    totalReports: 0,
    resolvedReports: 0,
    averageResponseTime: 0,
    systemUptime: 0
  })
  const [realTimeData, setRealTimeData] = useState({
    activeCalls: 0,
    emergencyAlerts: 0,
    activeDispatches: 0,
    systemHealth: 'Good'
  })
  const [userEngagement, setUserEngagement] = useState([])
  const [crimeTrends, setCrimeTrends] = useState([])
  const [responseMetrics, setResponseMetrics] = useState({
    averageResponseTime: 0,
    dispatchEfficiency: 0,
    resolutionRate: 0
  })
  
  // Heatmap state variables
  const [reports, setReports] = useState([])
  const [selectedCrimeTypeHeatmap, setSelectedCrimeTypeHeatmap] = useState('')
  const [timeRange, setTimeRange] = useState('30')
  const [intensity, setIntensity] = useState(5)
  const [radius, setRadius] = useState(50)
  const [showConcentricCircles, setShowConcentricCircles] = useState(false)
  const [referencePoint, setReferencePoint] = useState(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [reportsPerPage] = useState(6)
  const [lastUpdate, setLastUpdate] = useState(null)
  const [availableCrimeTypes, setAvailableCrimeTypes] = useState([])
  const [showPoliceStations, setShowPoliceStations] = useState(true)


      

  // Fetch system metrics from Firebase
  const fetchSystemMetrics = async () => {
    try {
      const [usersSnapshot, reportsSnapshot, callsSnapshot, alertsSnapshot] = await Promise.all([
        get(ref(realtimeDb, 'civilian/civilian account')),
        get(ref(realtimeDb, 'civilian/civilian crime reports')),
        get(ref(realtimeDb, 'voip_calls')),
        get(ref(realtimeDb, 'sos_alerts'))
      ])
      
      const totalUsers = usersSnapshot.exists() ? Object.keys(usersSnapshot.val()).length : 0
      const totalReports = reportsSnapshot.exists() ? Object.keys(reportsSnapshot.val()).length : 0
      const resolvedReports = reportsSnapshot.exists() ? 
        Object.values(reportsSnapshot.val()).filter(report => report.status === 'Resolved').length : 0
      
      const activeCalls = callsSnapshot.exists() ? 
        Object.values(callsSnapshot.val()).filter(call => call.status === 'answered' || call.status === 'ringing').length : 0
      
      const emergencyAlerts = alertsSnapshot.exists() ? 
        Object.values(alertsSnapshot.val()).filter(alert => alert.status === 'active' || alert.status === 'pending').length : 0
      
      setSystemMetrics({
        totalUsers,
        activeUsers: Math.floor(totalUsers * 0.7), // 70% active users
        totalReports,
        resolvedReports,
        averageResponseTime: 15.5, // minutes
        systemUptime: 99.8 // percentage
      })
      
      setRealTimeData({
        activeCalls,
        emergencyAlerts,
        activeDispatches: Math.floor(totalReports * 0.3), // 30% of reports are dispatched
        systemHealth: emergencyAlerts > 5 ? 'Critical' : emergencyAlerts > 2 ? 'Warning' : 'Good'
      })
      
    } catch (err) {
      console.error('Error fetching system metrics:', err)
    }
  }

  // Fetch user engagement data
  const fetchUserEngagement = async () => {
    try {
      const notificationsRef = ref(realtimeDb, 'notifications')
      const snapshot = await get(notificationsRef)
      
      if (snapshot.exists()) {
        const notificationsData = snapshot.val()
        const engagementData = []
        
        // Process notifications to calculate engagement
        Object.keys(notificationsData).forEach(userId => {
          const userNotifications = notificationsData[userId]
          const totalNotifications = Object.keys(userNotifications).length
          const readNotifications = Object.values(userNotifications).filter(n => n.isRead).length
          const engagementRate = totalNotifications > 0 ? (readNotifications / totalNotifications) * 100 : 0
          
          engagementData.push({
            userId,
            engagementRate,
            totalNotifications,
            readNotifications
          })
        })
        
        setUserEngagement(engagementData)
      }
    } catch (err) {
      console.error('Error fetching user engagement:', err)
    }
  }

  // Fetch crime trends
  const fetchCrimeTrends = async () => {
    try {
      const reportsRef = ref(realtimeDb, 'civilian/civilian crime reports')
      const snapshot = await get(reportsRef)
      
      if (snapshot.exists()) {
        const reportsData = snapshot.val()
        const trends = {}
        
        Object.values(reportsData).forEach(report => {
          const crimeType = report.crimeType || 'Unknown'
          const month = new Date(report.dateTime || report.createdAt).toISOString().substring(0, 7)
          
          if (!trends[month]) {
            trends[month] = {}
          }
          if (!trends[month][crimeType]) {
            trends[month][crimeType] = 0
          }
          trends[month][crimeType]++
        })
        
        const trendArray = Object.keys(trends).map(month => ({
          month,
          data: trends[month]
        })).sort((a, b) => a.month.localeCompare(b.month))
        
        setCrimeTrends(trendArray)
      }
    } catch (err) {
      console.error('Error fetching crime trends:', err)
    }
  }

  // Calculate response metrics
  const calculateResponseMetrics = async () => {
    try {
      const reportsRef = ref(realtimeDb, 'civilian/civilian crime reports')
      const snapshot = await get(reportsRef)
      
      if (snapshot.exists()) {
        const reportsData = snapshot.val()
        const reports = Object.values(reportsData)
        
        const resolvedReports = reports.filter(report => report.status === 'Resolved')
        const totalReports = reports.length
        
        // Calculate average response time (simplified)
        const responseTimes = resolvedReports.map(report => {
          const createdAt = new Date(report.dateTime || report.createdAt)
          const resolvedAt = new Date(report.resolvedAt || new Date())
          return (resolvedAt - createdAt) / (1000 * 60) // minutes
        })
        
        const averageResponseTime = responseTimes.length > 0 
          ? responseTimes.reduce((sum, time) => sum + time, 0) / responseTimes.length 
          : 0
        
        const resolutionRate = totalReports > 0 ? (resolvedReports.length / totalReports) * 100 : 0
        const dispatchEfficiency = totalReports > 0 ? (reports.filter(r => r.status === 'Dispatched').length / totalReports) * 100 : 0
        
        setResponseMetrics({
          averageResponseTime: Math.round(averageResponseTime * 10) / 10,
          dispatchEfficiency: Math.round(dispatchEfficiency * 10) / 10,
          resolutionRate: Math.round(resolutionRate * 10) / 10
        })
      }
    } catch (err) {
      console.error('Error calculating response metrics:', err)
    }
  }

  // Heatmap data processing functions
  const getFilteredReports = () => {
    let filtered = reports.filter(report => 
      report.location?.latitude && report.location?.longitude
    )

    // Filter by crime type with improved matching
    if (selectedCrimeTypeHeatmap) {
      filtered = filtered.filter(report => {
        const reportCrimeType = report.crimeType || ''
        const selectedType = selectedCrimeTypeHeatmap.toLowerCase()
        
        // Exact match first
        if (reportCrimeType.toLowerCase() === selectedType) {
          return true
        }
        
        // Partial match for variations
        if (reportCrimeType.toLowerCase().includes(selectedType)) {
          return true
        }
        
        // Handle specific cases
        if (selectedType === 'breaking and entering' && 
            (reportCrimeType.toLowerCase().includes('breaking') || 
             reportCrimeType.toLowerCase().includes('burglary'))) {
          return true
        }
        
        if (selectedType === 'vehicle theft' && 
            (reportCrimeType.toLowerCase().includes('vehicle') || 
             reportCrimeType.toLowerCase().includes('car'))) {
          return true
        }
        
        if (selectedType === 'drug-related' && 
            reportCrimeType.toLowerCase().includes('drug')) {
          return true
        }
        
        if (selectedType === 'domestic violence' && 
            (reportCrimeType.toLowerCase().includes('domestic') || 
             reportCrimeType.toLowerCase().includes('violence'))) {
          return true
        }
        
        return false
      })
    }

    // Filter by time range
    if (timeRange !== 'all') {
      const days = parseInt(timeRange)
      const cutoffDate = new Date()
      cutoffDate.setDate(cutoffDate.getDate() - days)
      
      filtered = filtered.filter(report => {
        const reportDate = new Date(report.dateTime || report.createdAt)
        return reportDate >= cutoffDate
      })
    }

    return filtered
  }

  // Create heatmap data points with proper intensity scaling
  const createHeatmapData = () => {
    const filteredReports = getFilteredReports()
    const heatmapPoints = []
    
    console.log(`Creating heatmap data from ${filteredReports.length} filtered reports`)
    
    // Group reports by location and create weighted points
    const locationGroups = new Map()
    
    filteredReports.forEach(report => {
      try {
        // Handle different location data formats from mobile app
        let lat, lng
        
        if (report.location) {
          lat = parseFloat(report.location.latitude || report.location.lat)
          lng = parseFloat(report.location.longitude || report.location.lng)
        } else {
          // Fallback to direct properties
          lat = parseFloat(report.latitude || report.lat)
          lng = parseFloat(report.longitude || report.lng)
        }
        
        // Validate coordinates
        if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) {
          console.warn('Invalid coordinates for report:', report.id, { lat, lng })
          return
        }
        
        // Check if coordinates are within reasonable bounds (Philippines)
        if (lat < 4 || lat > 22 || lng < 116 || lng > 127) {
          console.warn('Coordinates outside Philippines bounds:', { lat, lng })
          return
        }
        
        const key = `${lat.toFixed(4)},${lng.toFixed(4)}`
        
        if (locationGroups.has(key)) {
          locationGroups.get(key).count++
          locationGroups.get(key).reports.push(report)
        } else {
          locationGroups.set(key, {
            lat,
            lng,
            count: 1,
            reports: [report]
          })
        }
      } catch (error) {
        console.warn('Error processing report for heatmap:', report.id, error)
      }
    })
    
    console.log(`Grouped into ${locationGroups.size} location clusters`)
    
    // Convert to heatmap format with intensity based on crime count and user intensity setting
    locationGroups.forEach(group => {
      // Base intensity from crime count (0-1)
      const baseIntensity = Math.min(1.0, group.count / 10)
      // Apply user intensity multiplier (1-10 scale to 0.1-1.0 multiplier)
      const userIntensityMultiplier = intensity / 10
      // Final intensity
      const finalIntensity = Math.min(1.0, baseIntensity * userIntensityMultiplier)
      
      heatmapPoints.push([group.lat, group.lng, finalIntensity])
    })
    
    console.log(`Created ${heatmapPoints.length} heatmap points with intensity multiplier: ${intensity}/10`)
    return heatmapPoints
  }

  // Debug function to test heatmap data
  const debugHeatmapData = () => {
    console.log('=== HEATMAP DEBUG INFO ===')
    console.log('Total reports:', reports.length)
    console.log('Reports with location:', reports.filter(r => r.location?.latitude && r.location?.longitude).length)
    console.log('Filtered reports:', getFilteredReports().length)
    console.log('Heatmap points:', createHeatmapData().length)
    console.log('Selected crime type:', selectedCrimeTypeHeatmap)
    console.log('Time range:', timeRange)
    console.log('Intensity:', intensity)
    console.log('Radius:', radius)
    
    // Show crime type distribution
    const crimeTypeCounts = {}
    reports.forEach(report => {
      const crimeType = report.crimeType || 'Unknown'
      crimeTypeCounts[crimeType] = (crimeTypeCounts[crimeType] || 0) + 1
    })
    console.log('Crime type distribution:', crimeTypeCounts)
    
    // Show filtered crime types
    if (selectedCrimeTypeHeatmap) {
      const filteredReports = getFilteredReports()
      const filteredCrimeTypes = filteredReports.map(r => r.crimeType || 'Unknown')
      console.log('Filtered crime types:', filteredCrimeTypes)
    }
    
    console.log('========================')
  }

  // Generate test data for heatmap if no real data exists
  const generateTestHeatmapData = () => {
    const testPoints = [
      [14.6042, 120.9822, 0.8], // Manila
      [14.5995, 120.9842, 0.6], // Tondo
      [14.6087, 120.9671, 0.9], // Binondo
      [14.6122, 120.9888, 0.4], // Quiapo
      [14.5895, 120.9755, 0.7], // Malate
    ]
    console.log('Generated test heatmap data:', testPoints.length, 'points')
    return testPoints
  }

  // Police station data for the area
  const policeStations = [
    {
      id: 'station-main',
      name: 'Tondo Police Station',
      position: [14.6100, 120.9800], // Approximate coordinates for 987-G Dagupan St, Tondo, Manila
      address: '987-G Dagupan St, Tondo, Manila, 1012 Metro Manila',
      officers: 50,
      status: 'Active',
      isMainStation: true
    }
  ]


  // Extract unique crime types from reports
  const extractCrimeTypes = (reportsArray) => {
    const crimeTypes = new Set()
    reportsArray.forEach(report => {
      if (report.crimeType && report.crimeType.trim()) {
        crimeTypes.add(report.crimeType.trim())
      }
    })
    return Array.from(crimeTypes).sort()
  }

  // Process real-time data for chart visualization
  const processRealtimeData = (data, timeWindow, crimeTypeFilter) => {
    const now = new Date()
    const timeWindowMs = {
      '1h': 60 * 60 * 1000,
      '6h': 6 * 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000
    }
    
    const cutoffTime = new Date(now.getTime() - timeWindowMs[timeWindow])
    
    // Filter data based on time window and crime type
    let filteredData = data.filter(item => {
      const itemTime = new Date(item.dateTime || item.createdAt || item.timestamp)
      const timeMatch = itemTime >= cutoffTime
      
      let crimeTypeMatch = true
      if (crimeTypeFilter && item.crimeType) {
        crimeTypeMatch = item.crimeType.toLowerCase() === crimeTypeFilter.toLowerCase()
      }
      
      return timeMatch && crimeTypeMatch
    })
    
    // Group data by time intervals (hourly for 24h, daily for 7d)
    const intervalMs = timeWindow === '7d' ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000
    const groupedData = {}
    
    filteredData.forEach(item => {
      const itemTime = new Date(item.dateTime || item.createdAt || item.timestamp)
      const intervalKey = Math.floor(itemTime.getTime() / intervalMs) * intervalMs
      
      if (!groupedData[intervalKey]) {
        groupedData[intervalKey] = 0
      }
      groupedData[intervalKey]++
    })
    
    // Convert to chart format
    const chartData = Object.entries(groupedData)
      .map(([timestamp, count]) => ({
        time: new Date(parseInt(timestamp)),
        value: count,
        label: new Date(parseInt(timestamp)).toLocaleTimeString('en-US', { 
          hour: '2-digit', 
          minute: '2-digit',
          hour12: false 
        })
      }))
      .sort((a, b) => a.time - b.time)
    
    return chartData
  }

  // Calculate chart statistics
  const calculateChartStats = (chartData) => {
    if (chartData.length === 0) {
      return {
        currentValue: 0,
        peakToday: 0,
        average: 0,
        trend: '+0%'
      }
    }
    
    const values = chartData.map(d => d.value)
    const currentValue = values[values.length - 1] || 0
    const peakToday = Math.max(...values)
    const average = values.reduce((sum, val) => sum + val, 0) / values.length
    
    // Calculate trend (compare first half vs second half)
    const midPoint = Math.floor(values.length / 2)
    const firstHalf = values.slice(0, midPoint)
    const secondHalf = values.slice(midPoint)
    
    let trend = '+0%'
    if (firstHalf.length > 0 && secondHalf.length > 0) {
      const firstAvg = firstHalf.reduce((sum, val) => sum + val, 0) / firstHalf.length
      const secondAvg = secondHalf.reduce((sum, val) => sum + val, 0) / secondHalf.length
      const trendValue = ((secondAvg - firstAvg) / firstAvg * 100).toFixed(1)
      trend = trendValue > 0 ? `+${trendValue}%` : `${trendValue}%`
    }
    
    return {
      currentValue: Math.round(currentValue),
      peakToday: Math.round(peakToday),
      average: Math.round(average * 10) / 10,
      trend
    }
  }

  // Fetch real-time chart data based on selected data source
  const fetchRealtimeChartData = async () => {
    try {
      let dataRef
      
      switch (selectedDataSource) {
        case 'reports':
          dataRef = ref(realtimeDb, 'civilian/civilian crime reports')
          break
        case 'calls':
          dataRef = ref(realtimeDb, 'voip_calls')
          break
        case 'alerts':
          dataRef = ref(realtimeDb, 'sos_alerts')
          break
        case 'users':
          dataRef = ref(realtimeDb, 'civilian/civilian account')
          break
        default:
          dataRef = ref(realtimeDb, 'civilian/civilian crime reports')
      }
      
      const snapshot = await get(dataRef)
      
      if (snapshot.exists()) {
        const rawData = snapshot.val()
        const dataArray = Object.entries(rawData).map(([key, data]) => {
          // Handle nested structure where data might be under reportId
          const reportData = data.reportId ? data[data.reportId] || data : data
          return {
            id: key,
            ...reportData,
            // Use dateTime for crime reports, createdAt for other data
            timestamp: reportData.dateTime || reportData.createdAt || reportData.timestamp || new Date().toISOString(),
            // Ensure crimeType is available for filtering
            crimeType: reportData.crimeType || 'Unknown'
          }
        })
        
        const processedData = processRealtimeData(dataArray, selectedTimeWindow, selectedCrimeTypeFilter)
        setRealtimeChartData(processedData)
        
        const stats = calculateChartStats(processedData)
        setChartStats(stats)
        
        console.log(`Real-time chart data updated: ${processedData.length} data points`)
        console.log('Chart stats:', stats)
      } else {
        setRealtimeChartData([])
        setChartStats({
          currentValue: 0,
          peakToday: 0,
          average: 0,
          trend: '+0%'
        })
      }
    } catch (err) {
      console.error('Error fetching real-time chart data:', err)
    }
  }

  // Combine historical and forecast data for the chart
  const combineHistoricalAndForecastData = () => {
    const now = new Date()
    const combinedData = []
    
    // Add historical data
    realtimeChartData.forEach((item, index) => {
      combinedData.push({
        ...item,
        isHistorical: true,
        type: 'historical'
      })
    })
    
    // Add forecast data if available
    if (forecastData.length > 0) {
      forecastData.forEach((forecastDay, index) => {
        // Create hourly forecast data for the day
        const forecastDate = new Date(forecastDay.date)
        
        // Generate hourly predictions for the forecast day
        Object.entries(forecastDay.hourlyBreakdown).forEach(([hour, count]) => {
          const forecastTime = new Date(forecastDate)
          forecastTime.setHours(parseInt(hour), 0, 0, 0)
          
          combinedData.push({
            time: forecastTime.toISOString(),
            value: count,
            label: forecastTime.toLocaleTimeString('en-US', { 
              hour: '2-digit', 
              minute: '2-digit',
              hour12: false 
            }),
            isHistorical: false,
            type: 'forecast',
            riskLevel: forecastDay.riskLevel,
            dayOfWeek: forecastDay.dayOfWeek
          })
        })
      })
    }
    
    // Sort by time
    combinedData.sort((a, b) => new Date(a.time) - new Date(b.time))
    setCombinedChartData(combinedData)
  }

  // Crime forecasting functions
  const generateCrimeForecast = (historicalData, period) => {
    if (historicalData.length === 0) return []
    
    const now = new Date()
    const forecastDays = period === '1week' ? 7 : period === '2weeks' ? 14 : 30
    const forecastData = []
    
    // Analyze historical patterns
    const hourlyPatterns = {}
    const dailyPatterns = {}
    const weeklyPatterns = {}
    
    historicalData.forEach(item => {
      const date = new Date(item.timestamp)
      const hour = date.getHours()
      const dayOfWeek = date.getDay()
      const weekOfMonth = Math.floor(date.getDate() / 7)
      
      hourlyPatterns[hour] = (hourlyPatterns[hour] || 0) + 1
      dailyPatterns[dayOfWeek] = (dailyPatterns[dayOfWeek] || 0) + 1
      weeklyPatterns[weekOfMonth] = (weeklyPatterns[weekOfMonth] || 0) + 1
    })
    
    // Calculate base rate
    const totalCrimes = historicalData.length
    const daysInHistory = Math.max(1, (new Date() - new Date(historicalData[0].timestamp)) / (1000 * 60 * 60 * 24))
    const baseRate = totalCrimes / daysInHistory
    
    // Generate forecast for each day
    for (let i = 1; i <= forecastDays; i++) {
      const forecastDate = new Date(now.getTime() + (i * 24 * 60 * 60 * 1000))
      const dayOfWeek = forecastDate.getDay()
      const weekOfMonth = Math.floor(forecastDate.getDate() / 7)
      
      // Calculate daily base prediction
      let dailyPrediction = baseRate
      
      // Apply day-of-week pattern
      const dayMultiplier = dailyPatterns[dayOfWeek] / (totalCrimes / 7) || 1
      dailyPrediction *= dayMultiplier
      
      // Apply weekly pattern
      const weekMultiplier = weeklyPatterns[weekOfMonth] / (totalCrimes / 4) || 1
      dailyPrediction *= weekMultiplier
      
      // Add some randomness for realism
      const randomFactor = 0.8 + (Math.random() * 0.4) // 0.8 to 1.2
      dailyPrediction *= randomFactor
      
      // Generate hourly breakdown
      const hourlyBreakdown = {}
      for (let hour = 0; hour < 24; hour++) {
        const hourMultiplier = (hourlyPatterns[hour] || 0) / (totalCrimes / 24) || 1
        hourlyBreakdown[hour] = Math.round((dailyPrediction / 24) * hourMultiplier)
      }
      
      forecastData.push({
        date: forecastDate.toISOString().split('T')[0],
        dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dayOfWeek],
        predictedCrimes: Math.round(dailyPrediction),
        hourlyBreakdown,
        riskLevel: dailyPrediction > baseRate * 1.5 ? 'High' : dailyPrediction > baseRate * 1.2 ? 'Medium' : 'Low'
      })
    }
    
    return forecastData
  }

  const generateForecastInsights = (forecastData, historicalData) => {
    if (forecastData.length === 0) return {
      predictedCrimeCount: 0,
      riskLevel: 'Low',
      peakHours: [],
      peakDays: [],
      recommendations: []
    }
    
    const totalPredicted = forecastData.reduce((sum, day) => sum + day.predictedCrimes, 0)
    const averageDaily = totalPredicted / forecastData.length
    
    // Find peak hours across all days
    const hourlyTotals = {}
    forecastData.forEach(day => {
      Object.entries(day.hourlyBreakdown).forEach(([hour, count]) => {
        hourlyTotals[hour] = (hourlyTotals[hour] || 0) + count
      })
    })
    
    const peakHours = Object.entries(hourlyTotals)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 3)
      .map(([hour, count]) => ({ hour: parseInt(hour), count }))
    
    // Find peak days
    const peakDays = forecastData
      .sort((a, b) => b.predictedCrimes - a.predictedCrimes)
      .slice(0, 3)
      .map(day => ({ date: day.date, dayOfWeek: day.dayOfWeek, crimes: day.predictedCrimes }))
    
    // Determine overall risk level
    const highRiskDays = forecastData.filter(day => day.riskLevel === 'High').length
    const riskLevel = highRiskDays > forecastData.length * 0.3 ? 'High' : 
                     highRiskDays > forecastData.length * 0.1 ? 'Medium' : 'Low'
    
    // Generate recommendations
    const recommendations = []
    if (riskLevel === 'High') {
      recommendations.push('Increase police patrols during peak hours')
      recommendations.push('Deploy additional resources in high-risk areas')
    }
    if (peakHours.some(h => h.hour >= 18 || h.hour <= 6)) {
      recommendations.push('Enhance night-time security measures')
    }
    if (peakDays.some(d => d.dayOfWeek === 'Friday' || d.dayOfWeek === 'Saturday')) {
      recommendations.push('Prepare for weekend crime surge')
    }
    if (totalPredicted > historicalData.length * 0.5) {
      recommendations.push('Consider community awareness campaigns')
    }
    
    return {
      predictedCrimeCount: totalPredicted,
      riskLevel,
      peakHours,
      peakDays,
      recommendations
    }
  }

  // ML-based crime prediction functions
  const trainMLModels = async () => {
    try {
      console.log('Training ML models...')
      
      // Fetch historical crime data
      const reportsRef = ref(realtimeDb, 'civilian/civilian crime reports')
      const snapshot = await get(reportsRef)
      
      if (!snapshot.exists()) {
        throw new Error('No historical crime data available for ML training')
      }
      
      const rawData = snapshot.val()
      const historicalData = Object.entries(rawData).map(([key, data]) => {
        const reportData = data.reportId ? data[data.reportId] || data : data
        return {
          id: key,
          ...reportData,
          timestamp: reportData.dateTime || reportData.createdAt || reportData.timestamp || new Date().toISOString(),
          crimeType: reportData.crimeType || 'Unknown',
          value: 1 // Each report counts as 1 crime
        }
      }).filter(item => {
        // Only include data from last 6 months for ML training
        const sixMonthsAgo = new Date()
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)
        return new Date(item.timestamp) >= sixMonthsAgo
      })
      
      if (historicalData.length < 50) {
        throw new Error('Insufficient historical data for ML training (minimum 50 records required)')
      }
      
      // Send data to ML API for training
      const response = await fetch(`${ML_API_BASE_URL}/api/train-models`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          firebase_data: historicalData
        })
      })
      
      const result = await response.json()
      
      if (result.success) {
        console.log('âœ… ML models trained successfully:', result.results)
        return result.results
      } else {
        throw new Error(result.error || 'ML training failed')
      }
      
    } catch (err) {
      console.error('âŒ Error training ML models:', err)
      throw err
    }
  }

  const fetchMLPredictions = async (crimeType, days) => {
    try {
      console.log(`ðŸ”® Fetching ML predictions for ${crimeType} (${days} days)`)
      
      const response = await fetch(`${ML_API_BASE_URL}/api/predict-crimes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          crime_type: crimeType,
          prediction_days: days
        })
      })
      
      const result = await response.json()
      
      if (result.success) {
        console.log(`âœ… ML predictions received for ${crimeType}:`, result.predictions.length, 'days')
        return result.predictions
      } else {
        throw new Error(result.error || 'ML prediction failed')
      }
      
    } catch (err) {
      console.error(`âŒ Error fetching ML predictions for ${crimeType}:`, err)
      throw err
    }
  }

  const fetchCrimeForecast = async () => {
    setForecastLoading(true)
    setForecastError(null)
    
    try {
      // First, try to get ML predictions
      try {
        console.log('Attempting ML-based predictions...')
        
        // Check if ML models are trained
        const statusResponse = await fetch(`${ML_API_BASE_URL}/api/model-status`)
        const statusResult = await statusResponse.json()
        
        if (statusResult.success && statusResult.total_models > 0) {
          console.log('âœ… ML models available, using ML predictions')
          
          // Get ML predictions
          const mlPredictions = await fetchMLPredictions(
            forecastCrimeType || 'All', 
            forecastPeriod === '1week' ? 7 : 
            forecastPeriod === '2weeks' ? 14 : 30
          )
          
          // Convert ML predictions to forecast format
          const forecast = mlPredictions.map(pred => ({
            date: pred.date,
            dayOfWeek: pred.day_of_week,
            predictedCrimes: Math.round(pred.predicted_crimes),
            hourlyBreakdown: {}, // Will be filled by hourly prediction
            riskLevel: pred.risk_level
          }))
          
          setForecastData(forecast)
          
          // Generate insights from ML predictions
          const insights = generateForecastInsights(forecast, [])
          setForecastInsights(insights)
          
          console.log('âœ… ML forecast generated:', forecast.length, 'days')
          return
        }
      } catch (mlError) {
        console.warn('ML prediction failed, falling back to statistical model:', mlError.message)
      }
      
      // Fallback to statistical model
      console.log('Using statistical model as fallback...')
      
      // Fetch historical crime data
      const reportsRef = ref(realtimeDb, 'civilian/civilian crime reports')
      const snapshot = await get(reportsRef)
      
      if (!snapshot.exists()) {
        throw new Error('No historical crime data available for forecasting')
      }
      
      const rawData = snapshot.val()
      const historicalData = Object.entries(rawData).map(([key, data]) => {
        const reportData = data.reportId ? data[data.reportId] || data : data
        return {
          id: key,
          ...reportData,
          timestamp: reportData.dateTime || reportData.createdAt || reportData.timestamp || new Date().toISOString(),
          crimeType: reportData.crimeType || 'Unknown'
        }
      }).filter(item => {
        // Filter by crime type if selected
        if (forecastCrimeType && item.crimeType !== forecastCrimeType) {
          return false
        }
        // Only include data from last 3 months for better forecasting
        const threeMonthsAgo = new Date()
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)
        return new Date(item.timestamp) >= threeMonthsAgo
      })
      
      if (historicalData.length < 10) {
        throw new Error('Insufficient historical data for accurate forecasting (minimum 10 records required)')
      }
      
      // Generate forecast
      const forecast = generateCrimeForecast(historicalData, forecastPeriod)
      setForecastData(forecast)
      
      // Generate insights
      const insights = generateForecastInsights(forecast, historicalData)
      setForecastInsights(insights)
      
      console.log('Statistical forecast generated:', forecast.length, 'days')
      
    } catch (err) {
      setForecastError(err.message)
      console.error('Error generating crime forecast:', err)
    } finally {
      setForecastLoading(false)
    }
  }
  // Fetch heatmap data from Firebase
  const fetchHeatmapData = async () => {
    try {
      const reportsRef = ref(realtimeDb, 'civilian/civilian crime reports')
      const snapshot = await get(reportsRef)
      
      if (snapshot.exists()) {
        const reportsData = snapshot.val()
        const reportsArray = Object.entries(reportsData).map(([key, data]) => ({
          id: key,
          ...data,
          // Ensure location data is properly formatted
          location: data.location || {
            latitude: data.latitude || data.lat,
            longitude: data.longitude || data.lng,
            address: data.address || data.location_address || 'Unknown location'
          }
        }))
        
        setReports(reportsArray)
        setAvailableCrimeTypes(extractCrimeTypes(reportsArray))
        setLastUpdate(new Date())
        console.log(`Loaded ${reportsArray.length} reports for heatmap`)
        console.log('Available crime types:', extractCrimeTypes(reportsArray))
      } else {
        setReports([])
        setAvailableCrimeTypes([])
        console.log('No crime reports found for heatmap')
      }
    } catch (err) {
      console.error('Error fetching heatmap data:', err)
    }
  }

  useEffect(() => {
    const initializeData = async () => {
      fetchSystemMetrics()
      fetchUserEngagement()
      fetchCrimeTrends()
      calculateResponseMetrics()
      
      // Fetch heatmap data
      fetchHeatmapData()
    }
    
    initializeData()
    
    // Set up real-time listeners
    const reportsRef = ref(realtimeDb, 'civilian/civilian crime reports')
    const callsRef = ref(realtimeDb, 'voip_calls')
    const alertsRef = ref(realtimeDb, 'sos_alerts')
    
    const unsubscribeReports = onValue(reportsRef, (snapshot) => {
      fetchSystemMetrics()
      calculateResponseMetrics()
      
       // Update heatmap data in real-time
       if (snapshot.exists()) {
         const reportsData = snapshot.val()
         const reportsArray = Object.entries(reportsData).map(([key, data]) => ({
           id: key,
           ...data,
           // Ensure location data is properly formatted
           location: data.location || {
             latitude: data.latitude || data.lat,
             longitude: data.longitude || data.lng,
             address: data.address || data.location_address || 'Unknown location'
           }
         }))
         
         setReports(reportsArray)
         setAvailableCrimeTypes(extractCrimeTypes(reportsArray))
         setLastUpdate(new Date())
         console.log(`Real-time heatmap update: ${reportsArray.length} reports`)
         console.log('Updated crime types:', extractCrimeTypes(reportsArray))
       }
    })
    
    const unsubscribeCalls = onValue(callsRef, () => {
      fetchSystemMetrics()
    })
    
    const unsubscribeAlerts = onValue(alertsRef, () => {
      fetchSystemMetrics()
    })
    
    return () => {
      off(reportsRef, 'value', unsubscribeReports)
      off(callsRef, 'value', unsubscribeCalls)
      off(alertsRef, 'value', unsubscribeAlerts)
    }
  }, [])



  // Reset heatmap page when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [selectedCrimeTypeHeatmap, timeRange])



  const userEngagementData = [
    { month: 'Jan', engagement: 75, crimeCount: 12 },
    { month: 'Feb', engagement: 85, crimeCount: 8 },
    { month: 'Mar', engagement: 65, crimeCount: 18 },
    { month: 'Apr', engagement: 90, crimeCount: 5 },
    { month: 'May', engagement: 70, crimeCount: 15 },
    { month: 'Jun', engagement: 80, crimeCount: 10 },
    { month: 'Jul', engagement: 60, crimeCount: 20 }
  ]
  const maxEngagement = Math.max(...userEngagementData.map(d => d.engagement))

  // Create heatmap data and filtered data
  const heatmapData = createHeatmapData()
  const filteredHeatmapData = getFilteredReports().reduce((clusters, report) => {
    try {
      let lat, lng
      
      if (report.location) {
        lat = parseFloat(report.location.latitude || report.location.lat)
        lng = parseFloat(report.location.longitude || report.location.lng)
      } else {
        lat = parseFloat(report.latitude || report.lat)
        lng = parseFloat(report.longitude || report.lng)
      }
      
      if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) return clusters
      
      const key = `${lat.toFixed(4)},${lng.toFixed(4)}`
      const existingCluster = clusters.find(c => c.key === key)
      
      if (existingCluster) {
        existingCluster.count++
        existingCluster.reports.push(report)
      } else {
        clusters.push({
          key,
          lat,
          lng,
          count: 1,
          reports: [report]
        })
      }
    } catch (error) {
      console.warn('Error processing report for filtered data:', report.id, error)
    }
    
    return clusters
  }, [])

  return (
    <div className="page-content">
      <div className="analytics-content">
        {/* Unified Analytics Header */}
        <div className="analytics-header">
          <h2>Crime Trend Analytics</h2>
          <div style={{ 
            marginTop: '1rem', 
            padding: '0.75rem', 
            background: '#f0f9ff', 
            borderRadius: '8px', 
            border: '1px solid #0ea5e9',
            fontSize: '0.9rem',
            color: '#0c4a6e'
          }}>
            <strong>Available Sections:</strong> ARIMA Forecasting → Real-time Chart → Crime Heatmap → <strong>Crime Forecasting & Prediction</strong>
            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem' }}>
              <strong>Scroll down</strong> to see the Crime Forecasting section with AI-powered predictions!
            </div>
          </div>
        </div>

        {/* Analytics Dashboard with Line Chart */}
        <div className="mb-8">
          <AnalyticsDashboard />
        </div>

        {/* Interactive Crime Heatmap */}
        <div className="heatmap-section">
          <div className="heatmap-header">
             <h3>Crime Heatmap</h3>
             
             {/* Loading state for heatmap */}
             {loading && (
               <div style={{ 
                 marginTop: '1rem', 
                 padding: '1rem', 
                 background: '#f0f9ff', 
                 borderRadius: '8px', 
                 border: '1px solid #0ea5e9',
                 display: 'flex',
                 alignItems: 'center',
                 gap: '0.5rem'
               }}>
                 <div style={{ 
                   width: '20px', 
                   height: '20px', 
                   border: '2px solid #0ea5e9', 
                   borderTop: '2px solid transparent', 
                   borderRadius: '50%', 
                   animation: 'spin 1s linear infinite' 
                 }}></div>
                 <span style={{ color: '#0c4a6e', fontWeight: '600' }}>Loading heatmap data...</span>
               </div>
             )}
             
             {/* Error state for heatmap */}
             {error && (
               <div style={{ 
                 marginTop: '1rem', 
                 padding: '1rem', 
                 background: '#fef2f2', 
                 borderRadius: '8px', 
                 border: '1px solid #ef4444',
                 color: '#dc2626'
               }}>
                 <strong>Error:</strong> {error}
               </div>
             )}
             
             {/* Real-time Data Status */}
             <div style={{ 
               marginTop: '1.5rem', 
               padding: '1.5rem', 
               background: '#f8fafc', 
               borderRadius: '12px', 
               border: '1px solid #e5e7eb',
               fontSize: '0.9rem'
             }}>
               <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                 <strong style={{ color: '#1e293b', fontSize: '1rem' }}>📊 Real-time Crime Data</strong>
                 {lastUpdate && (
                   <small style={{ color: '#6b7280' }}>
                     Last updated: {lastUpdate.toLocaleTimeString()}
                   </small>
                 )}
               </div>
               <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                 <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                   <strong style={{ color: '#1e293b' }}>Total Reports:</strong> {reports.length}
                 </div>
                 <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                   <strong style={{ color: '#1e293b' }}>Filtered Reports:</strong> {getFilteredReports().length}
                 </div>
                 <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                   <strong style={{ color: '#1e293b' }}>Heatmap Points:</strong> {createHeatmapData().length}
                 </div>
                 <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                   <strong style={{ color: '#1e293b' }}>With Location:</strong> {reports.filter(r => r.location?.latitude && r.location?.longitude).length}
                 </div>
               </div>
               
               {error && (
                 <div style={{ 
                   marginTop: '1rem', 
                   padding: '1rem', 
                   background: '#fef2f2', 
                   borderRadius: '8px', 
                   border: '1px solid #ef4444',
                   color: '#dc2626'
                 }}>
                   <strong>Error:</strong> {error}
                 </div>
               )}
            
            {/* Real-time Data Status */}
            <div style={{ 
              marginTop: '1.5rem', 
              padding: '1.5rem', 
              background: '#f8fafc', 
              borderRadius: '12px', 
              border: '1px solid #e5e7eb',
              fontSize: '0.9rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <strong style={{ color: '#1e293b', fontSize: '1rem' }}>Real-time Crime Data</strong>
                {lastUpdate && (
                  <small style={{ color: '#6b7280' }}>
                    Last updated: {lastUpdate.toLocaleTimeString()}
                  </small>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                  <strong style={{ color: '#1e293b' }}>Total Reports:</strong> {reports.length}
                </div>
                <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                  <strong style={{ color: '#1e293b' }}>Filtered Reports:</strong> {getFilteredReports().length}
                </div>
                <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                  <strong style={{ color: '#1e293b' }}>Heatmap Points:</strong> {createHeatmapData().length}
                </div>
                <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                  <strong style={{ color: '#1e293b' }}>With Location:</strong> {reports.filter(r => r.location?.latitude && r.location?.longitude).length}
                </div>
              </div>
            </div>
          </div>

          <div className="heatmap-content">
            <div className="map-container">
              <div className="map-wrapper">
                <MapContainer
                  center={[14.6042, 120.9822]} // Manila, Philippines
                  zoom={11}
                  style={{ height: '500px', width: '100%' }}
                  className="dark-map"
                >
                  <TileLayer
                    attribution='Leaflet | Â© OpenStreetMap contributors'
                    url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                    subdomains="abcd"
                    maxZoom={20}
                  />
                  
                  {/* Heatmap Layer */}
                  <HeatmapLayer 
                    data={createHeatmapData().length > 0 ? createHeatmapData() : generateTestHeatmapData()} 
                    intensity={intensity} 
                    radius={radius} 
                  />
                  
                  {/* Police Station Markers */}
                  {showPoliceStations && policeStations.map((station) => (
                    <Marker
                      key={station.id}
                      position={station.position}
                      icon={L.divIcon({
                        className: 'police-station-marker',
                        html: `
                          <div style="
                            position: relative;
                            width: 24px;
                            height: 32px;
                          ">
                            <div style="
                              position: absolute;
                              top: 0;
                              left: 50%;
                              transform: translateX(-50%);
                              width: 20px;
                              height: 20px;
                              background: #dc2626;
                              border: 2px solid #ffffff;
                              border-radius: 50%;
                              display: flex;
                              align-items: center;
                              justify-content: center;
                              box-shadow: 0 2px 6px rgba(0,0,0,0.3);
                            ">
                              <div style="
                                width: 8px;
                                height: 8px;
                                background: #ffffff;
                                border-radius: 50%;
                              "></div>
                            </div>
                            <div style="
                              position: absolute;
                              top: 18px;
                              left: 50%;
                              transform: translateX(-50%);
                              width: 0;
                              height: 0;
                              border-left: 6px solid transparent;
                              border-right: 6px solid transparent;
                              border-top: 12px solid #dc2626;
                              filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
                            "></div>
                          </div>
                        `,
                        iconSize: [24, 32],
                        iconAnchor: [12, 32]
                      })}
                    >
                      <Popup>
                        <div style={{ padding: '8px', minWidth: '200px' }}>
                          <h4 style={{ margin: '0 0 8px 0', color: '#dc2626', fontSize: '14px' }}>
                            {station.name}
                          </h4>
                          <p style={{ margin: '4px 0', fontSize: '12px', color: '#374151' }}>
                            {station.address}
                          </p>
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>
                <div className="map-legend">
                  <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-primary)' }}>Crime Density</h4>
                  <div className="legend-item">
                    <div className="legend-color" style={{ backgroundColor: '#0000ff' }}></div>
                    <span className="legend-label">Low</span>
                  </div>
                  <div className="legend-item">
                    <div className="legend-color" style={{ backgroundColor: '#00ffff' }}></div>
                    <span className="legend-label">Medium-Low</span>
                  </div>
                  <div className="legend-item">
                    <div className="legend-color" style={{ backgroundColor: '#00ff00' }}></div>
                    <span className="legend-label">Medium</span>
                  </div>
                  <div className="legend-item">
                    <div className="legend-color" style={{ backgroundColor: '#ffff00' }}></div>
                    <span className="legend-label">Medium-High</span>
                  </div>
                  <div className="legend-item">
                    <div className="legend-color" style={{ backgroundColor: '#ff8000' }}></div>
                    <span className="legend-label">High</span>
                  </div>
                  <div className="legend-item">
                    <div className="legend-color" style={{ backgroundColor: '#ff0000' }}></div>
                    <span className="legend-label">Very High</span>
                  </div>
                  
                  
                  {showPoliceStations && (
                    <div className="legend-item">
                      <div className="legend-color" style={{ 
                        background: '#dc2626', 
                        clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                        width: '12px',
                        height: '12px'
                      }}></div>
                      <span className="legend-label">Police Station</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="heatmap-controls">
              <div className="control-section">
                <h3>Filter Options</h3>
                 <div className="filter-group">
                   <label>Crime Type:</label>
                   <select 
                     value={selectedCrimeTypeHeatmap} 
                     onChange={(e) => setSelectedCrimeTypeHeatmap(e.target.value)}
                   >
                     <option value="">All Types</option>
                     <option value="Theft">Theft</option>
                     <option value="Assault">Assault</option>
                     <option value="Vandalism">Vandalism</option>
                     <option value="Fraud">Fraud</option>
                     <option value="Harassment">Harassment</option>
                     <option value="Breaking and Entering">Breaking and Entering</option>
                     <option value="Vehicle Theft">Vehicle Theft</option>
                     <option value="Drug-related">Drug-related</option>
                     <option value="Domestic Violence">Domestic Violence</option>
                     <option value="Other">Other</option>
                   </select>
                 </div>
                 <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                   <strong style={{ color: '#1e293b' }}>Filtered Reports:</strong> {getFilteredReports().length}
                 </div>
                 <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                   <strong style={{ color: '#1e293b' }}>Heatmap Points:</strong> {createHeatmapData().length}
                 </div>
                 <div style={{ padding: '0.75rem', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
                   <strong style={{ color: '#1e293b' }}>With Location:</strong> {reports.filter(r => r.location?.latitude && r.location?.longitude).length}
                 </div>
               </div>
             </div>
           </div>

           <div className="heatmap-content">
             <div className="map-container">
               <div className="map-wrapper">
                 <MapContainer
                   center={[14.6042, 120.9822]} // Manila, Philippines
                   zoom={11}
                   style={{ height: '500px', width: '100%' }}
                   className="dark-map"
                 >
                   <TileLayer
                     attribution='Leaflet | © OpenStreetMap contributors'
                     url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                     subdomains="abcd"
                     maxZoom={20}
                   />
                   
                   {/* Heatmap Layer */}
                   <HeatmapLayer 
                     data={createHeatmapData().length > 0 ? createHeatmapData() : generateTestHeatmapData()} 
                     intensity={intensity} 
                     radius={radius} 
                   />
                   
                   {/* Police Station Markers */}
                   {showPoliceStations && policeStations.map((station) => (
                     <Marker
                       key={station.id}
                       position={station.position}
                       icon={L.divIcon({
                         className: 'police-station-marker',
                         html: `
                           <div style="
                             position: relative;
                             width: 24px;
                             height: 32px;
                           ">
                             <div style="
                               position: absolute;
                               top: 0;
                               left: 50%;
                               transform: translateX(-50%);
                               width: 20px;
                               height: 20px;
                               background: #dc2626;
                               border: 2px solid #ffffff;
                               border-radius: 50%;
                               display: flex;
                               align-items: center;
                               justify-content: center;
                               box-shadow: 0 2px 6px rgba(0,0,0,0.3);
                             ">
                               <div style="
                                 width: 8px;
                                 height: 8px;
                                 background: #ffffff;
                                 border-radius: 50%;
                               "></div>
                             </div>
                             <div style="
                               position: absolute;
                               top: 18px;
                               left: 50%;
                               transform: translateX(-50%);
                               width: 0;
                               height: 0;
                               border-left: 6px solid transparent;
                               border-right: 6px solid transparent;
                               border-top: 12px solid #dc2626;
                               filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
                             "></div>
                           </div>
                         `,
                         iconSize: [24, 32],
                         iconAnchor: [12, 32]
                       })}
                     >
                       <Popup>
                         <div style={{ padding: '8px', minWidth: '200px' }}>
                           <h4 style={{ margin: '0 0 8px 0', color: '#dc2626', fontSize: '14px' }}>
                             {station.name}
                           </h4>
                           <p style={{ margin: '4px 0', fontSize: '12px', color: '#374151' }}>
                             {station.address}
                           </p>
                         </div>
                       </Popup>
                     </Marker>
                   ))}
                 </MapContainer>
                 <div className="map-legend">
                   <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-primary)' }}>Crime Density</h4>
                   <div className="legend-item">
                     <div className="legend-color" style={{ backgroundColor: '#0000ff' }}></div>
                     <span className="legend-label">Low</span>
                   </div>
                   <div className="legend-item">
                     <div className="legend-color" style={{ backgroundColor: '#00ffff' }}></div>
                     <span className="legend-label">Medium-Low</span>
                   </div>
                   <div className="legend-item">
                     <div className="legend-color" style={{ backgroundColor: '#00ff00' }}></div>
                     <span className="legend-label">Medium</span>
                   </div>
                   <div className="legend-item">
                     <div className="legend-color" style={{ backgroundColor: '#ffff00' }}></div>
                     <span className="legend-label">Medium-High</span>
                   </div>
                   <div className="legend-item">
                     <div className="legend-color" style={{ backgroundColor: '#ff8000' }}></div>
                     <span className="legend-label">High</span>
                   </div>
                   <div className="legend-item">
                     <div className="legend-color" style={{ backgroundColor: '#ff0000' }}></div>
                     <span className="legend-label">Very High</span>
                   </div>
                   
                   
                   {showPoliceStations && (
                     <div className="legend-item">
                       <div className="legend-color" style={{ 
                         background: '#dc2626', 
                         clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                         width: '12px',
                         height: '12px'
                       }}></div>
                       <span className="legend-label">Police Station</span>
                     </div>
                   )}
                 </div>
               </div>
             </div>

             <div className="heatmap-controls">
               <div className="control-section">
                 <h3>Filter Options</h3>
                  <div className="filter-group">
                    <label>Crime Type:</label>
                    <select 
                      value={selectedCrimeTypeHeatmap} 
                      onChange={(e) => setSelectedCrimeTypeHeatmap(e.target.value)}
                    >
                      <option value="">All Types</option>
                      <option value="Theft">Theft</option>
                      <option value="Assault">Assault</option>
                      <option value="Vandalism">Vandalism</option>
                      <option value="Fraud">Fraud</option>
                      <option value="Harassment">Harassment</option>
                      <option value="Breaking and Entering">Breaking and Entering</option>
                      <option value="Vehicle Theft">Vehicle Theft</option>
                      <option value="Drug-related">Drug-related</option>
                      <option value="Domestic Violence">Domestic Violence</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                 <div className="filter-group">
                   <label>Time Range:</label>
                   <select 
                     value={timeRange} 
                     onChange={(e) => setTimeRange(e.target.value)}
                   >
                     <option value="7">Last 7 days</option>
                     <option value="30">Last 30 days</option>
                     <option value="90">Last 90 days</option>
                     <option value="all">All time</option>
                   </select>
                 </div>
               </div>

               <div className="control-section">
                 <h3>Heatmap Settings</h3>
                 <div className="setting-group">
                   <label>Intensity: {intensity}/10</label>
                   <input 
                     type="range" 
                     min="1" 
                     max="10" 
                     value={intensity}
                     onChange={(e) => setIntensity(parseInt(e.target.value))}
                   />
                   <small style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                     Controls heatmap intensity
                   </small>
                 </div>
                  <div className="setting-group">
                    <label>Radius: {radius}px</label>
                    <input 
                      type="range" 
                      min="10" 
                      max="100" 
                      value={radius}
                      onChange={(e) => setRadius(parseInt(e.target.value))}
                    />
                    <small style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                      Controls heatmap radius & blur
                    </small>
                  </div>
                  <div className="setting-group">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input 
                        type="checkbox" 
                        checked={showPoliceStations}
                        onChange={(e) => setShowPoliceStations(e.target.checked)}
                        style={{ margin: 0 }}
                      />
                      Show Police Stations
                    </label>
                    <small style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                      Display police station location on map
                    </small>
                  </div>
                </div>

              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}

export default Analytics
